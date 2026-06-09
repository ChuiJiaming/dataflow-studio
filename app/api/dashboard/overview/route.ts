import {
  AuditAction,
  LlmUsageCallType,
  RunAiReportStatus,
  TaskRunStatus,
  TaskStatus,
} from "@prisma/client";

import { writeAuditLog } from "@/lib/audit";
import {
  isEmptyCollegeScope,
  listStudentNosInScope,
  resolveScopedRunAccess,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import { getViewerFromRequest } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { shanghaiDayKey } from "@/lib/stat/date";
import { fail, ok } from "@/lib/stat/http";

const RECENT_RUN_LIMIT = 10;
const OVERVIEW_CANDIDATE_DEFAULT_PAGE_SIZE = 10;
const OVERVIEW_CANDIDATE_MAX_PAGE_SIZE = 50;

const RUN_STATUSES: TaskRunStatus[] = [
  TaskRunStatus.PENDING,
  TaskRunStatus.RUNNING,
  TaskRunStatus.SUCCESS,
  TaskRunStatus.FAILED,
];

const AI_STATUSES = [
  "NOT_STARTED",
  RunAiReportStatus.QUEUED,
  RunAiReportStatus.PROCESSING,
  RunAiReportStatus.SUCCESS,
  RunAiReportStatus.PARTIAL,
  RunAiReportStatus.FAILED,
  RunAiReportStatus.SKIPPED,
  RunAiReportStatus.CANCELED,
] as const;

const AUDIT_ACTIONS: AuditAction[] = [
  AuditAction.QUERY,
  AuditAction.CREATE,
  AuditAction.UPDATE,
  AuditAction.DELETE,
  AuditAction.EXPORT,
  AuditAction.LOGIN,
  AuditAction.TASK_RUN,
];

type RunRow = {
  id: bigint;
  runNo: string;
  status: TaskRunStatus;
  startedAt: Date | null;
  finishedAt: Date | null;
  triggeredBy: string | null;
  task: {
    taskName: string;
  };
  _count: {
    results: number;
  };
  aiReport: {
    status: RunAiReportStatus;
    startedAt: Date | null;
    finishedAt: Date | null;
    reportText: string | null;
  } | null;
};

function readGroupByAllCount(value: unknown) {
  if (!value || typeof value !== "object") {
    return 0;
  }

  if ("_all" in value && typeof (value as { _all?: unknown })._all === "number") {
    return (value as { _all: number })._all;
  }

  return 0;
}

function readGroupByTotalTokens(value: unknown) {
  if (!value || typeof value !== "object") {
    return 0;
  }

  if (
    "totalTokens" in value &&
    typeof (value as { totalTokens?: unknown }).totalTokens === "number"
  ) {
    return (value as { totalTokens: number }).totalTokens;
  }

  return 0;
}

function toTimestamp(value?: Date | null) {
  if (!value) {
    return null;
  }
  const ts = value.getTime();
  return Number.isFinite(ts) ? ts : null;
}

function parsePositiveInt(input: string | null, fallback: number, max = Number.MAX_SAFE_INTEGER) {
  if (!input) {
    return fallback;
  }
  const value = Number.parseInt(input, 10);
  if (!Number.isFinite(value) || value < 1) {
    return fallback;
  }
  return Math.min(value, max);
}

function buildRunItem(input: {
  row: RunRow;
  candidateCount: number;
  resultCount?: number;
  userNameByEmail: Map<string, string>;
  canViewReportOverride?: boolean;
}) {
  const row = input.row;
  const runFinishedAtTs = toTimestamp(row.finishedAt);
  const aiFinishedAtTs = toTimestamp(row.aiReport?.finishedAt);
  const runStartedAtTs = toTimestamp(row.startedAt);
  const aiStartedAtTs = toTimestamp(row.aiReport?.startedAt);

  const statDurationMs =
    runStartedAtTs !== null && runFinishedAtTs !== null
      ? Math.max(0, runFinishedAtTs - runStartedAtTs)
      : null;
  const aiDurationMs =
    aiStartedAtTs !== null && aiFinishedAtTs !== null
      ? Math.max(0, aiFinishedAtTs - aiStartedAtTs)
      : null;
  const totalDurationMs =
    statDurationMs === null && aiDurationMs === null
      ? null
      : (statDurationMs ?? 0) + (aiDurationMs ?? 0);
  const lastCompletedAtTs =
    runFinishedAtTs === null && aiFinishedAtTs === null
      ? null
      : Math.max(
          runFinishedAtTs ?? Number.NEGATIVE_INFINITY,
          aiFinishedAtTs ?? Number.NEGATIVE_INFINITY
        );

  const aiStatus = row.aiReport?.status ?? "NOT_STARTED";
  const reportText = row.aiReport?.reportText?.trim() ?? "";
  const canViewReport =
    typeof input.canViewReportOverride === "boolean"
      ? input.canViewReportOverride
      : Boolean(
          reportText &&
            (row.aiReport?.status === RunAiReportStatus.SUCCESS ||
              row.aiReport?.status === RunAiReportStatus.PARTIAL)
        );

  const normalizedTriggeredBy = row.triggeredBy?.trim();
  const triggeredByName = normalizedTriggeredBy
    ? input.userNameByEmail.get(normalizedTriggeredBy) ??
      (normalizedTriggeredBy.includes("@") ? null : normalizedTriggeredBy)
    : null;

  return {
    id: row.id.toString(),
    runNo: row.runNo,
    taskName: row.task.taskName,
    status: row.status,
    aiStatus,
    candidateCount: input.candidateCount,
    resultCount: input.resultCount ?? row._count.results,
    triggeredByName,
    lastCompletedAt: lastCompletedAtTs === null ? null : new Date(lastCompletedAtTs),
    totalDurationMs,
    canViewReport,
  };
}

export async function GET(request: Request) {
  try {
    const requestUrl = new URL(request.url);
    const candidatePage = parsePositiveInt(requestUrl.searchParams.get("candidatePage"), 1);
    const candidatePageSize = parsePositiveInt(
      requestUrl.searchParams.get("candidatePageSize"),
      OVERVIEW_CANDIDATE_DEFAULT_PAGE_SIZE,
      OVERVIEW_CANDIDATE_MAX_PAGE_SIZE
    );

    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    const scope = resolveViewerAccessScope(viewer);
    const isCollegeRestricted = scope.isCollegeRestricted;

    const runStatusCounts = Object.fromEntries(
      RUN_STATUSES.map((status) => [status, 0])
    ) as Record<TaskRunStatus, number>;
    const aiStatusCounts = Object.fromEntries(
      AI_STATUSES.map((status) => [status, 0])
    ) as Record<(typeof AI_STATUSES)[number], number>;
    const auditActionCounts = Object.fromEntries(
      AUDIT_ACTIONS.map((action) => [action, 0])
    ) as Record<AuditAction, number>;

    if (isCollegeRestricted && isEmptyCollegeScope(scope)) {
      await writeAuditLog({
        userId: viewer.userId,
        action: "QUERY",
        resourceType: "dashboard_overview",
        request,
      });

      return ok({
        scale: {
          studentTotal: 0,
          latestCandidateTotal: 0,
          transactionTotal: 0,
          dataRange: {
            startDate: null,
            endDate: null,
          },
        },
        ops: {
          taskTotal: 0,
          enabledTaskTotal: 0,
          runTotal: 0,
          runStatusCounts,
        },
        ai: {
          runStatusCounts: aiStatusCounts,
          usage: {
            calls: 0,
            totalTokens: 0,
            personalTokens: 0,
            summaryTokens: 0,
            chatTokens: 0,
            firstAt: null,
            lastAt: null,
          },
        },
        audit: {
          total: 0,
          actionCounts: auditActionCounts,
        },
        latestRun: null,
        quickDownloads: {
          latestCandidateExportRun: null,
          latestReportDocxRun: null,
        },
        latestRunCandidates: {
          total: 0,
          paging: {
            page: candidatePage,
            pageSize: candidatePageSize,
            total: 0,
          },
          items: [],
        },
        refreshedAt: new Date(),
      });
    }

    const scopedStudentNos = await listStudentNosInScope(scope);
    const scopedStudentNoFilter =
      isCollegeRestricted && scopedStudentNos
        ? {
            in: scopedStudentNos,
          }
        : undefined;

    let studentTotal = 0;
    let cardTransactionAggregate: {
      _count: { _all: number };
      _min: { txnTime: Date | null };
      _max: { txnTime: Date | null };
    } = {
      _count: { _all: 0 },
      _min: { txnTime: null },
      _max: { txnTime: null },
    };
    let taskTotal = 0;
    let enabledTaskTotal = 0;
    let runTotal = 0;
    let llmUsageTotals: {
      _count: { _all: number };
      _sum: { totalTokens: number | null };
      _min: { createdAt: Date | null };
      _max: { createdAt: Date | null };
    } = {
      _count: { _all: 0 },
      _sum: { totalTokens: 0 },
      _min: { createdAt: null },
      _max: { createdAt: null },
    };
    const llmUsageByType = new Map<string, number>();
    let auditTotal = 0;
    let latestRunRow: RunRow | null = null;
    let latestCandidateExportRun: {
      id: bigint;
      runNo: string;
      startedAt: Date | null;
      finishedAt: Date | null;
      task: { taskName: string };
    } | null = null;
    let latestReportDocxRun: {
      id: bigint;
      runNo: string;
      startedAt: Date | null;
      finishedAt: Date | null;
      task: { taskName: string };
      aiReport: { finishedAt: Date | null; reportText: string | null } | null;
    } | null = null;
    let latestCandidateTotal = 0;
    let latestRunCandidatePage = candidatePage;
    let latestRunScopedResultTotal = 0;
    let latestRunCandidateRows: Array<{
      id: bigint;
      studentNo: string;
      totalTxnCount: number;
      totalAmount: { toString: () => string } | number;
      consumeDays: number;
      avgMonthlyTxnCount: { toString: () => string } | number;
      avgDailyAmount: { toString: () => string } | number;
      student: {
        studentNo: string;
        name: string;
        collegeCode: string;
        collegeName: string;
        majorName: string;
        grade: string;
        className: string;
      };
    }> = [];

    const latestRunSelect = {
      id: true,
      runNo: true,
      status: true,
      startedAt: true,
      finishedAt: true,
      triggeredBy: true,
      task: {
        select: {
          taskName: true,
        },
      },
      _count: {
        select: {
          results: true,
        },
      },
      aiReport: {
        select: {
          status: true,
          startedAt: true,
          finishedAt: true,
          reportText: true,
        },
      },
    } as const;

    if (isCollegeRestricted) {
      studentTotal = await prisma.student.count({
        where: {
          collegeCode: {
            in: scope.collegeCodes,
          },
        },
      });

      cardTransactionAggregate = await prisma.cardTransaction.aggregate({
        where: scopedStudentNoFilter
          ? {
              studentNo: scopedStudentNoFilter,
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

      const scopedRunAccess = await resolveScopedRunAccess({
        scope,
      });
      if (scopedRunAccess.visibleRunId) {
        latestRunRow = await prisma.statTaskRun.findUnique({
          where: {
            id: scopedRunAccess.visibleRunId,
          },
          select: latestRunSelect,
        });
      }

      if (latestRunRow) {
        const [candidateCount, scopedResultCount] = await prisma.$transaction([
          prisma.statTaskResult.count({
            where: {
              runId: latestRunRow.id,
              isCandidate: true,
              student: {
                collegeCode: {
                  in: scope.collegeCodes,
                },
              },
            },
          }),
          prisma.statTaskResult.count({
            where: {
              runId: latestRunRow.id,
              student: {
                collegeCode: {
                  in: scope.collegeCodes,
                },
              },
            },
          }),
        ]);

        const candidateTotalPages = Math.max(
          1,
          Math.ceil(candidateCount / candidatePageSize)
        );
        const effectiveCandidatePage = Math.min(candidatePage, candidateTotalPages);
        const candidates =
          candidateCount <= 0
            ? []
            : await prisma.statTaskResult.findMany({
                where: {
                  runId: latestRunRow.id,
                  isCandidate: true,
                  student: {
                    collegeCode: {
                      in: scope.collegeCodes,
                    },
                  },
                },
                select: {
                  id: true,
                  studentNo: true,
                  totalTxnCount: true,
                  totalAmount: true,
                  consumeDays: true,
                  avgMonthlyTxnCount: true,
                  avgDailyAmount: true,
                  student: {
                    select: {
                      studentNo: true,
                      name: true,
                      collegeCode: true,
                      collegeName: true,
                      majorName: true,
                      grade: true,
                      className: true,
                    },
                  },
                },
                orderBy: [{ avgDailyAmount: "asc" }],
                skip: (effectiveCandidatePage - 1) * candidatePageSize,
                take: candidatePageSize,
              });

        latestRunCandidatePage = effectiveCandidatePage;

        latestCandidateTotal = candidateCount;
        latestRunScopedResultTotal = scopedResultCount;
        latestRunCandidateRows = candidates;

        if (candidateCount > 0) {
          latestCandidateExportRun = {
            id: latestRunRow.id,
            runNo: latestRunRow.runNo,
            startedAt: latestRunRow.startedAt,
            finishedAt: latestRunRow.finishedAt,
            task: {
              taskName: latestRunRow.task.taskName,
            },
          };
        }
        if (scopedResultCount > 0) {
          latestReportDocxRun = {
            id: latestRunRow.id,
            runNo: latestRunRow.runNo,
            startedAt: latestRunRow.startedAt,
            finishedAt: latestRunRow.finishedAt,
            task: {
              taskName: latestRunRow.task.taskName,
            },
            aiReport: latestRunRow.aiReport
              ? {
                  finishedAt: latestRunRow.aiReport.finishedAt,
                  reportText: latestRunRow.aiReport.reportText,
                }
              : null,
          };
        }

        runTotal = scopedResultCount > 0 ? 1 : 0;
        runStatusCounts[latestRunRow.status] = 1;
        const latestAiStatus = latestRunRow.aiReport?.status ?? "NOT_STARTED";
        aiStatusCounts[latestAiStatus] = 1;
      }
    } else {
      const [
        studentTotalRaw,
        cardTransactionAggregateRaw,
        taskTotalRaw,
        enabledTaskTotalRaw,
        runTotalRaw,
        runStatusRows,
        aiStatusRows,
        auditTotalRaw,
        auditActionRows,
        llmUsageTotalsRaw,
        llmUsageByTypeRows,
        latestRunRowRaw,
        latestCandidateExportRunRaw,
        latestReportDocxRunRows,
      ] = await prisma.$transaction([
        prisma.student.count(),
        prisma.cardTransaction.aggregate({
          _count: {
            _all: true,
          },
          _min: {
            txnTime: true,
          },
          _max: {
            txnTime: true,
          },
        }),
        prisma.statTask.count(),
        prisma.statTask.count({
          where: {
            status: TaskStatus.ENABLED,
          },
        }),
        prisma.statTaskRun.count(),
        prisma.statTaskRun.groupBy({
          by: ["status"],
          orderBy: {
            status: "asc",
          },
          _count: {
            _all: true,
          },
        }),
        prisma.statRunAiReport.groupBy({
          by: ["status"],
          orderBy: {
            status: "asc",
          },
          _count: {
            _all: true,
          },
        }),
        prisma.auditLog.count(),
        prisma.auditLog.groupBy({
          by: ["action"],
          orderBy: {
            action: "asc",
          },
          _count: {
            _all: true,
          },
        }),
        prisma.llmUsageLog.aggregate({
          where: {
            callType: {
              in: [
                LlmUsageCallType.STUDENT_SUMMARY,
                LlmUsageCallType.RUN_REPORT,
                LlmUsageCallType.CHAT_ASSISTANT,
              ],
            },
          },
          _count: {
            _all: true,
          },
          _sum: {
            totalTokens: true,
          },
          _min: {
            createdAt: true,
          },
          _max: {
            createdAt: true,
          },
        }),
        prisma.llmUsageLog.groupBy({
          by: ["callType"],
          orderBy: {
            callType: "asc",
          },
          where: {
            callType: {
              in: [
                LlmUsageCallType.STUDENT_SUMMARY,
                LlmUsageCallType.RUN_REPORT,
                LlmUsageCallType.CHAT_ASSISTANT,
              ],
            },
          },
          _count: {
            _all: true,
          },
          _sum: {
            totalTokens: true,
          },
        }),
        prisma.statTaskRun.findFirst({
          select: latestRunSelect,
          orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        }),
        prisma.statTaskRun.findFirst({
          where: {
            results: {
              some: {
                isCandidate: true,
              },
            },
          },
          select: {
            id: true,
            runNo: true,
            startedAt: true,
            finishedAt: true,
            task: {
              select: {
                taskName: true,
              },
            },
          },
          orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        }),
        prisma.statTaskRun.findMany({
          where: {
            aiReport: {
              is: {
                status: {
                  in: [RunAiReportStatus.SUCCESS, RunAiReportStatus.PARTIAL],
                },
                reportText: {
                  not: null,
                },
              },
            },
          },
          select: {
            id: true,
            runNo: true,
            startedAt: true,
            finishedAt: true,
            task: {
              select: {
                taskName: true,
              },
            },
            aiReport: {
              select: {
                finishedAt: true,
                reportText: true,
              },
            },
          },
          orderBy: [{ startedAt: "desc" }, { id: "desc" }],
          take: RECENT_RUN_LIMIT,
        }),
      ]);

      studentTotal = studentTotalRaw;
      cardTransactionAggregate = cardTransactionAggregateRaw;
      taskTotal = taskTotalRaw;
      enabledTaskTotal = enabledTaskTotalRaw;
      runTotal = runTotalRaw;
      auditTotal = auditTotalRaw;
      llmUsageTotals = llmUsageTotalsRaw;
      latestRunRow = latestRunRowRaw;
      latestCandidateExportRun = latestCandidateExportRunRaw;
      latestReportDocxRun =
        latestReportDocxRunRows.find((row) => (row.aiReport?.reportText?.trim() ?? "").length > 0) ??
        null;

      for (const row of runStatusRows) {
        runStatusCounts[row.status] = readGroupByAllCount(row._count);
      }
      let aiStartedRuns = 0;
      for (const row of aiStatusRows) {
        const count = readGroupByAllCount(row._count);
        aiStatusCounts[row.status] = count;
        aiStartedRuns += count;
      }
      aiStatusCounts.NOT_STARTED = Math.max(0, runTotalRaw - aiStartedRuns);
      for (const row of auditActionRows) {
        auditActionCounts[row.action] = readGroupByAllCount(row._count);
      }
      for (const row of llmUsageByTypeRows) {
        llmUsageByType.set(row.callType, readGroupByTotalTokens(row._sum));
      }
    }

    if (latestRunRow && !isCollegeRestricted) {
      latestCandidateTotal = await prisma.statTaskResult.count({
        where: {
          runId: latestRunRow.id,
          isCandidate: true,
        },
      });
      latestRunScopedResultTotal = latestRunRow._count.results;
      const candidateTotalPages = Math.max(
        1,
        Math.ceil(latestCandidateTotal / candidatePageSize)
      );
      const effectiveCandidatePage = Math.min(candidatePage, candidateTotalPages);
      latestRunCandidatePage = effectiveCandidatePage;
      latestRunCandidateRows = await prisma.statTaskResult.findMany({
        where: {
          runId: latestRunRow.id,
          isCandidate: true,
        },
        select: {
          id: true,
          studentNo: true,
          totalTxnCount: true,
          totalAmount: true,
          consumeDays: true,
          avgMonthlyTxnCount: true,
          avgDailyAmount: true,
          student: {
            select: {
              studentNo: true,
              name: true,
              collegeCode: true,
              collegeName: true,
              majorName: true,
              grade: true,
              className: true,
            },
          },
        },
        orderBy: [{ avgDailyAmount: "asc" }],
        skip: (effectiveCandidatePage - 1) * candidatePageSize,
        take: candidatePageSize,
      });
    }

    const triggeredByEmails = latestRunRow?.triggeredBy?.trim()?.includes("@")
      ? [latestRunRow.triggeredBy.trim()]
      : [];
    const usersByEmail =
      triggeredByEmails.length === 0
        ? []
        : await prisma.user.findMany({
            where: {
              email: {
                in: triggeredByEmails,
              },
            },
            select: {
              email: true,
              name: true,
            },
          });
    const userNameByEmail = new Map(usersByEmail.map((item) => [item.email, item.name]));

    const latestRun = latestRunRow
      ? buildRunItem({
          row: latestRunRow,
          candidateCount: latestCandidateTotal,
          resultCount: isCollegeRestricted ? latestRunScopedResultTotal : latestRunRow._count.results,
          canViewReportOverride:
            isCollegeRestricted && latestRunScopedResultTotal > 0
              ? true
              : undefined,
          userNameByEmail,
        })
      : null;

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "dashboard_overview",
      request,
    });

    return ok({
      scale: {
        studentTotal,
        latestCandidateTotal,
        transactionTotal: cardTransactionAggregate._count._all,
        dataRange: {
          startDate: cardTransactionAggregate._min.txnTime
            ? shanghaiDayKey(cardTransactionAggregate._min.txnTime)
            : null,
          endDate: cardTransactionAggregate._max.txnTime
            ? shanghaiDayKey(cardTransactionAggregate._max.txnTime)
            : null,
        },
      },
      ops: {
        taskTotal,
        enabledTaskTotal,
        runTotal,
        runStatusCounts,
      },
      ai: {
        runStatusCounts: aiStatusCounts,
        usage: {
          calls: llmUsageTotals._count._all,
          totalTokens: llmUsageTotals._sum.totalTokens ?? 0,
          personalTokens: llmUsageByType.get(LlmUsageCallType.STUDENT_SUMMARY) ?? 0,
          summaryTokens: llmUsageByType.get(LlmUsageCallType.RUN_REPORT) ?? 0,
          chatTokens: llmUsageByType.get(LlmUsageCallType.CHAT_ASSISTANT) ?? 0,
          firstAt: llmUsageTotals._min.createdAt ?? null,
          lastAt: llmUsageTotals._max.createdAt ?? null,
        },
      },
      audit: {
        total: auditTotal,
        actionCounts: auditActionCounts,
      },
      latestRun,
      quickDownloads: {
        latestCandidateExportRun: latestCandidateExportRun
          ? {
              id: latestCandidateExportRun.id.toString(),
              runNo: latestCandidateExportRun.runNo,
              taskName: latestCandidateExportRun.task.taskName,
              finishedAt: latestCandidateExportRun.finishedAt ?? null,
            }
          : null,
        latestReportDocxRun: latestReportDocxRun
          ? {
              id: latestReportDocxRun.id.toString(),
              runNo: latestReportDocxRun.runNo,
              taskName: latestReportDocxRun.task.taskName,
              finishedAt:
                latestReportDocxRun.aiReport?.finishedAt ??
                latestReportDocxRun.finishedAt ??
                null,
            }
          : null,
      },
      latestRunCandidates: {
        total: latestCandidateTotal,
        paging: {
          page: latestRunCandidatePage,
          pageSize: candidatePageSize,
          total: latestCandidateTotal,
        },
        items: latestRunCandidateRows.map((item) => ({
          id: item.id.toString(),
          studentNo: item.studentNo,
          totalTxnCount: item.totalTxnCount,
          totalAmount: item.totalAmount.toString(),
          consumeDays: item.consumeDays,
          avgMonthlyTxnCount: item.avgMonthlyTxnCount.toString(),
          avgDailyAmount: item.avgDailyAmount.toString(),
          student: {
            studentNo: item.student.studentNo,
            name: item.student.name,
            collegeCode: item.student.collegeCode,
            collegeName: item.student.collegeName,
            majorName: item.student.majorName,
            grade: item.student.grade,
            className: item.student.className,
          },
        })),
      },
      refreshedAt: new Date(),
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Failed to load overview.", 500);
  }
}
