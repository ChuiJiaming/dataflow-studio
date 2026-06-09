import { Prisma, TxnStatus } from "@prisma/client";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  isEmptyCollegeScope,
  listStudentNosInScope,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import { getApiViewerFromToken } from "@/lib/open-api-auth";
import { prisma } from "@/lib/prisma";
import { shanghaiDayKey } from "@/lib/stat/date";
import { fail, ok } from "@/lib/stat/http";
import { pagingSchema } from "@/lib/stat/validation";

const shanghaiDatePattern = /^\d{4}-\d{2}-\d{2}$/;

const listCardTransactionsQuerySchema = pagingSchema
  .extend({
    keyword: z.string().trim().min(1).max(64).optional(),
    studentNo: z.string().trim().min(1).max(32).optional(),
    txnType: z.string().trim().min(1).max(32).optional(),
    txnStatus: z.nativeEnum(TxnStatus).optional(),
    startDate: z.string().regex(shanghaiDatePattern).optional(),
    endDate: z.string().regex(shanghaiDatePattern).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.startDate && value.endDate && value.endDate < value.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "endDate must be greater than or equal to startDate",
        path: ["endDate"],
      });
    }
  });

function toShanghaiDateTime(date: string, isEndOfDay = false) {
  return new Date(
    `${date}T${isEndOfDay ? "23:59:59.999" : "00:00:00.000"}+08:00`
  );
}

const UNKNOWN_STUDENT = Object.freeze({
  name: "未知学生",
  collegeName: "未知学院",
  grade: "未知年级",
  className: "未知班级",
});

export async function GET(request: Request) {
  try {
    const auth = await getApiViewerFromToken(request, "data.read");
    if (!auth.ok) {
      return fail(auth.message, auth.status);
    }
    const viewer = auth.viewer;
    const scope = resolveViewerAccessScope(viewer);

    const searchParams = new URL(request.url).searchParams;
    const query = listCardTransactionsQuerySchema.parse({
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
      keyword: searchParams.get("keyword") ?? undefined,
      studentNo: searchParams.get("studentNo") ?? undefined,
      txnType: searchParams.get("txnType") ?? undefined,
      txnStatus: searchParams.get("txnStatus") ?? undefined,
      startDate: searchParams.get("startDate") ?? undefined,
      endDate: searchParams.get("endDate") ?? undefined,
    });
    if (scope.isCollegeRestricted && isEmptyCollegeScope(scope)) {
      return ok({
        items: [],
        paging: {
          page: query.page,
          pageSize: query.pageSize,
          total: 0,
        },
        summary: {
          totalAll: 0,
          dataRange: {
            startDate: null,
            endDate: null,
          },
        },
      });
    }

    const scopedStudentNos = await listStudentNosInScope(scope);
    if (scope.isCollegeRestricted && scopedStudentNos && scopedStudentNos.length === 0) {
      return ok({
        items: [],
        paging: {
          page: query.page,
          pageSize: query.pageSize,
          total: 0,
        },
        summary: {
          totalAll: 0,
          dataRange: {
            startDate: null,
            endDate: null,
          },
        },
      });
    }

    const summaryAggregate = await prisma.cardTransaction.aggregate({
      where: scope.isCollegeRestricted
        ? {
            studentNo: {
              in: scopedStudentNos ?? [],
            },
          }
        : undefined,
      _count: {
        _all: true,
      },
      _min: {
        txnTime: true,
      },
      _max: {
        txnTime: true,
      },
    });

    const dataRangeStart = summaryAggregate._min.txnTime
      ? shanghaiDayKey(summaryAggregate._min.txnTime)
      : null;
    const dataRangeEnd = summaryAggregate._max.txnTime
      ? shanghaiDayKey(summaryAggregate._max.txnTime)
      : null;

    let boundedStartDate = query.startDate;
    let boundedEndDate = query.endDate;
    if (dataRangeStart && dataRangeEnd) {
      if (boundedStartDate && boundedStartDate < dataRangeStart) {
        boundedStartDate = dataRangeStart;
      }
      if (boundedEndDate && boundedEndDate > dataRangeEnd) {
        boundedEndDate = dataRangeEnd;
      }
      if (
        boundedStartDate &&
        boundedEndDate &&
        boundedEndDate < boundedStartDate
      ) {
        boundedEndDate = boundedStartDate;
      }
    } else {
      boundedStartDate = undefined;
      boundedEndDate = undefined;
    }

    const keywordStudentNos =
      query.keyword && query.keyword.length > 0
        ? (
            await prisma.student.findMany({
              where: {
                collegeCode: scope.isCollegeRestricted
                  ? {
                      in: scope.collegeCodes,
                    }
                  : undefined,
                name: {
                  contains: query.keyword,
                  mode: "insensitive",
                },
              },
              select: {
                studentNo: true,
              },
            })
          ).map((item) => item.studentNo)
        : [];

    const normalizedQueryStudentNo = query.studentNo?.trim() || "";
    if (
      scope.isCollegeRestricted &&
      normalizedQueryStudentNo &&
      !(scopedStudentNos ?? []).includes(normalizedQueryStudentNo)
    ) {
      return ok({
        items: [],
        paging: {
          page: query.page,
          pageSize: query.pageSize,
          total: 0,
        },
        summary: {
          totalAll: summaryAggregate._count._all,
          dataRange: {
            startDate: dataRangeStart,
            endDate: dataRangeEnd,
          },
        },
      });
    }

    const keywordConditions: Prisma.CardTransactionWhereInput[] = query.keyword
      ? [
          {
            sourceTxnId: {
              contains: query.keyword,
              mode: "insensitive",
            },
          },
          {
            studentNo: {
              contains: query.keyword,
              mode: "insensitive",
            },
          },
          {
            terminalName: {
              contains: query.keyword,
              mode: "insensitive",
            },
          },
          {
            txnType: {
              contains: query.keyword,
              mode: "insensitive",
            },
          },
        ]
      : [];
    if (keywordStudentNos.length > 0) {
      keywordConditions.push({
        studentNo: {
          in: keywordStudentNos,
        },
      });
    }

    const where: Prisma.CardTransactionWhereInput = {
      studentNo: scope.isCollegeRestricted
        ? normalizedQueryStudentNo
          ? normalizedQueryStudentNo
          : {
              in: scopedStudentNos ?? [],
            }
        : query.studentNo,
      txnType: query.txnType,
      txnStatus: query.txnStatus,
      txnTime:
        boundedStartDate || boundedEndDate
          ? {
              gte: boundedStartDate
                ? toShanghaiDateTime(boundedStartDate)
                : undefined,
              lte: boundedEndDate
                ? toShanghaiDateTime(boundedEndDate, true)
                : undefined,
            }
          : undefined,
      OR: keywordConditions.length > 0 ? keywordConditions : undefined,
    };

    const [total, transactionItems] = await Promise.all([
      prisma.cardTransaction.count({ where }),
      prisma.cardTransaction.findMany({
        where,
        select: {
          id: true,
          sourceTxnId: true,
          studentNo: true,
          txnTime: true,
          amount: true,
          terminalName: true,
          txnType: true,
          txnStatus: true,
        },
        orderBy: [{ txnTime: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    const studentNos = Array.from(
      new Set(transactionItems.map((item) => item.studentNo))
    );
    const studentRows =
      studentNos.length > 0
        ? await prisma.student.findMany({
            where: {
              studentNo: {
                in: studentNos,
              },
              collegeCode: scope.isCollegeRestricted
                ? {
                    in: scope.collegeCodes,
                  }
                : undefined,
            },
            select: {
              studentNo: true,
              name: true,
              collegeName: true,
              grade: true,
              className: true,
            },
          })
        : [];
    const studentByNo = new Map(
      studentRows.map((student) => [
        student.studentNo,
        {
          name: student.name,
          collegeName: student.collegeName,
          grade: student.grade,
          className: student.className,
        },
      ])
    );
    const items = transactionItems.map((item) => ({
      ...item,
      student: studentByNo.get(item.studentNo) ?? UNKNOWN_STUDENT,
    }));

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "open_api_card_transactions",
      requestPayload: {
        authMode: viewer.authMode,
        tokenId: viewer.tokenId,
        scope: "data.read",
        query,
      },
      request,
    });

    return ok({
      items,
      paging: {
        page: query.page,
        pageSize: query.pageSize,
        total,
      },
      summary: {
        totalAll: summaryAggregate._count._all,
        dataRange: {
          startDate: dataRangeStart,
          endDate: dataRangeEnd,
        },
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail(
        "Invalid card transactions query parameters.",
        400,
        error.flatten()
      );
    }

    return fail(
      error instanceof Error
        ? error.message
        : "Failed to list card transactions.",
      500
    );
  }
}
