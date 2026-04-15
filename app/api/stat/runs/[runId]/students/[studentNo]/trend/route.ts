import { Prisma, TxnStatus } from "@prisma/client";

import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest } from "@/lib/authz";
import {
  isStudentVisibleToScope,
  resolveScopedRunAccess,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import { prisma } from "@/lib/prisma";
import { endOfShanghaiDay, shanghaiDayKey, startOfShanghaiDay } from "@/lib/stat/date";
import { fail, ok, parseBigIntParam } from "@/lib/stat/http";
import { VALID_TXN_TYPES } from "@/lib/stat/constants";

type RouteContext = {
  params: Promise<{ runId: string; studentNo: string }>;
};

type DailyTrendRow = {
  date: string;
  txnCount: number;
  totalAmount: number;
  transactions: Array<{
    txnTime: string;
    amount: number;
  }>;
};

const shanghaiClockFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Shanghai",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function formatShanghaiClockTime(value: Date) {
  const parts = shanghaiClockFormatter.formatToParts(value);

  const hour = parts.find((part) => part.type === "hour")?.value;
  const minute = parts.find((part) => part.type === "minute")?.value;
  const second = parts.find((part) => part.type === "second")?.value;

  if (!hour || !minute || !second) {
    return "--:--:--";
  }

  return `${hour}:${minute}:${second}`;
}

function buildDailyTrendSeries(
  startDate: string,
  endDate: string,
  dailyAggregates: Map<
    string,
    {
      txnCount: number;
      totalAmountCents: number;
      transactions: Array<{
        txnTime: string;
        amount: number;
      }>;
    }
  >
): DailyTrendRow[] {
  const series: DailyTrendRow[] = [];

  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return series;
  }

  const cursor = new Date(start);
  while (cursor <= end) {
    const dateKey = cursor.toISOString().slice(0, 10);
    const dayAggregate = dailyAggregates.get(dateKey);

    series.push({
      date: dateKey,
      txnCount: dayAggregate?.txnCount ?? 0,
      totalAmount: Number(((dayAggregate?.totalAmountCents ?? 0) / 100).toFixed(2)),
      transactions: dayAggregate?.transactions ?? [],
    });

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return series;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    const scope = resolveViewerAccessScope(viewer);

    const { runId, studentNo } = await context.params;
    const parsedRunId = parseBigIntParam(runId, "runId");
    const scopedRunAccess = await resolveScopedRunAccess({
      scope,
      requestedRunId: parsedRunId,
    });
    if (scope.isCollegeRestricted && scopedRunAccess.reason !== "OK") {
      return fail("Run not found.", 404);
    }
    const normalizedStudentNo = studentNo.trim();

    if (!normalizedStudentNo) {
      return fail("studentNo is required.", 400);
    }

    if (
      scope.isCollegeRestricted &&
      !(await isStudentVisibleToScope({
        scope,
        studentNo: normalizedStudentNo,
      }))
    ) {
      return fail("Student result not found in this run.", 404);
    }

    const [run, runResult] = await prisma.$transaction([
      prisma.statTaskRun.findUnique({
        where: { id: parsedRunId },
        select: {
          id: true,
          runNo: true,
          task: {
            select: {
              startDate: true,
              endDate: true,
            },
          },
        },
      }),
      prisma.statTaskResult.findUnique({
        where: {
          runId_studentNo: {
            runId: parsedRunId,
            studentNo: normalizedStudentNo,
          },
        },
        select: {
          studentNo: true,
          student: {
            select: {
              name: true,
              collegeName: true,
              grade: true,
              className: true,
            },
          },
        },
      }),
    ]);

    if (!run) {
      return fail("Run not found.", 404);
    }

    if (!runResult) {
      return fail("Student result not found in this run.", 404);
    }

    const periodStart = startOfShanghaiDay(run.task.startDate);
    const periodEnd = endOfShanghaiDay(run.task.endDate);
    const rangeStartDate = run.task.startDate.toISOString().slice(0, 10);
    const rangeEndDate = run.task.endDate.toISOString().slice(0, 10);

    const transactions = await prisma.cardTransaction.findMany({
      where: {
        studentNo: normalizedStudentNo,
        txnTime: {
          gte: periodStart,
          lte: periodEnd,
        },
        txnStatus: TxnStatus.SUCCESS,
        amount: {
          gt: new Prisma.Decimal(0),
        },
        txnType: {
          in: [...VALID_TXN_TYPES],
        },
      },
      select: {
        txnTime: true,
        amount: true,
      },
      orderBy: [{ txnTime: "asc" }],
    });

    const dailyAggregates = new Map<
      string,
      {
        txnCount: number;
        totalAmountCents: number;
        transactions: Array<{
          txnTime: string;
          amount: number;
        }>;
      }
    >();
    let totalTxnCount = 0;
    let totalAmountCents = 0;

    for (const transaction of transactions) {
      const dayKey = shanghaiDayKey(transaction.txnTime);
      const amountCents = Math.round(Number(transaction.amount.toString()) * 100);
      const amount = Number(transaction.amount.toString());

      totalTxnCount += 1;
      totalAmountCents += amountCents;

      const current = dailyAggregates.get(dayKey) ?? {
        txnCount: 0,
        totalAmountCents: 0,
        transactions: [],
      };
      current.txnCount += 1;
      current.totalAmountCents += amountCents;
      current.transactions.push({
        txnTime: formatShanghaiClockTime(transaction.txnTime),
        amount: Number(amount.toFixed(2)),
      });
      dailyAggregates.set(dayKey, current);
    }

    const daily = buildDailyTrendSeries(rangeStartDate, rangeEndDate, dailyAggregates);

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "stat_run_student_trend",
      resourceId: `${run.id.toString()}:${normalizedStudentNo}`,
      requestPayload: {
        runId: run.id.toString(),
        runNo: run.runNo,
        studentNo: normalizedStudentNo,
      },
      request,
    });

    return ok({
      student: {
        studentNo: runResult.studentNo,
        ...runResult.student,
      },
      range: {
        startDate: rangeStartDate,
        endDate: rangeEndDate,
      },
      summary: {
        totalTxnCount,
        totalAmount: Number((totalAmountCents / 100).toFixed(2)),
      },
      daily,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("runId")) {
      return fail(error.message, 400);
    }

    return fail(
      error instanceof Error ? error.message : "Failed to get run student trend.",
      500
    );
  }
}
