import { Prisma, RunAiReportStatus, TaskRunStatus, TxnStatus } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { VALID_TXN_TYPES } from "@/lib/stat/constants";
import { endOfShanghaiDay, shanghaiDayKey, startOfShanghaiDay } from "@/lib/stat/date";
import { convertMonthlyThresholdByWindow, shouldConvertMetricThreshold } from "@/lib/stat/window";

export type JsonRenderSpec = {
  root: string;
  elements: Record<
    string,
    {
      type: "ToolCard";
      props: {
        title: string;
        description?: string | null;
        status?: string | null;
        metrics?: Array<{ label: string; value: string }>;
        actions?: Array<{ label: string; href: string; disabled?: boolean }>;
      };
      children?: string[];
    }
  >;
};

export type RunSummaryCardData = {
  cardType: "run-summary-card";
  runId: string;
  runNo: string;
  taskName: string;
  statStatus: TaskRunStatus;
  aiStatus: RunAiReportStatus | "NOT_STARTED";
  candidateCount: number;
  startedAt: string | null;
  finishedAt: string | null;
  statDurationSeconds: number | null;
  aiDurationSeconds: number | null;
  totalDurationSeconds: number | null;
  candidate: {
    available: boolean;
    url: string | null;
    reason: string | null;
  };
  report: {
    available: boolean;
    url: string | null;
    reason: string | null;
  };
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
  jsonRenderSpec: JsonRenderSpec;
};

export type RunCandidateStructureCardData = {
  cardType: "run-candidate-structure-card";
  runId: string;
  runNo: string;
  taskName: string;
  candidateCount: number;
  gradeDistribution: Array<{
    grade: string;
    count: number;
    ratio: number;
  }>;
  collegeDistribution: Array<{
    collegeName: string;
    count: number;
    ratio: number;
  }>;
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
};

export type DownloadActionsCardData = {
  cardType: "download-actions-card";
  runId: string;
  runNo: string;
  taskName: string;
  candidate: {
    available: boolean;
    url: string | null;
    reason: string | null;
  };
  report: {
    available: boolean;
    url: string | null;
    reason: string | null;
  };
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
  jsonRenderSpec: JsonRenderSpec;
};

export type StudentTrendChartCardData = {
  cardType: "student-trend-chart-card";
  runId: string;
  runNo: string;
  studentNo: string;
  studentName: string;
  range: {
    startDate: string;
    endDate: string;
  };
  summary: {
    totalTxnCount: number;
    totalAmount: number;
    noConsumptionDays: number;
    peakAmount: number;
  };
  daily: Array<{
    date: string;
    totalAmount: number;
    txnCount: number;
  }>;
};

export type TransactionsMonthlyTrendCardData = {
  cardType: "transactions-monthly-trend-card";
  dataRange: {
    startDate: string | null;
    endDate: string | null;
  };
  monthly: Array<{
    month: string;
    txnCount: number;
    totalAmount: number;
  }>;
  summary: {
    monthCount: number;
    totalTxnCount: number;
    totalAmount: number;
    avgMonthlyAmount: number;
    peakMonth: string | null;
    peakMonthAmount: number;
  };
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
};

export type TransactionsDataRangeCardData = {
  cardType: "transactions-data-range-card";
  dataRange: {
    startDate: string | null;
    endDate: string | null;
  };
  summary: {
    totalTxnCount: number;
    totalAmount: number;
    cutoffDate: string | null;
  };
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
};

export type ViewerProfileCardData = {
  cardType: "viewer-profile-card";
  viewer: {
    userId: string;
    name: string;
    loginType: "LOCAL" | "SSO" | "MIXED";
    stableId: string | null;
    departmentCode: string | null;
    departmentName: string | null;
    identityType: string | null;
    identityName: string | null;
    email: string;
    roleCodes: string[];
    roleNames: string[];
  };
  context: {
    pathname: string | null;
    pageLabel: string;
  };
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
};

export type StudentsOverviewCardData = {
  cardType: "students-overview-card";
  totalStudents: number;
  totalColleges: number;
  totalGrades: number;
  dataRange: {
    startDate: string | null;
    endDate: string | null;
  };
  topColleges: Array<{
    collegeName: string;
    count: number;
    ratio: number;
  }>;
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
};

export type StudentsCollegeDistributionCardData = {
  cardType: "students-college-distribution-card";
  totalStudents: number;
  items: Array<{
    collegeName: string;
    count: number;
    ratio: number;
  }>;
};

export type StudentsGradeDistributionCardData = {
  cardType: "students-grade-distribution-card";
  totalStudents: number;
  items: Array<{
    grade: string;
    count: number;
    ratio: number;
  }>;
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
};

export type StudentsCollegeQueryCardData =
  | {
      cardType: "students-college-query-card";
      status: "found";
      query: string;
      resolvedCollege: string;
      totalStudents: number;
      totalInCollege: number;
      ratio: number;
      gradeDistribution: Array<{
        grade: string;
        count: number;
        ratioInCollege: number;
      }>;
      quickPrompts: Array<{
        label: string;
        prompt: string;
      }>;
    }
  | {
      cardType: "students-college-query-card";
      status: "not_found";
      query: string;
      suggestions: Array<{
        label: string;
        prompt: string;
      }>;
    };

export type StudentsGradeQueryCardData =
  | {
      cardType: "students-grade-query-card";
      status: "found";
      query: string;
      resolvedGrade: string;
      totalStudents: number;
      totalInGrade: number;
      ratio: number;
      topColleges: Array<{
        collegeName: string;
        count: number;
        ratioInGrade: number;
      }>;
      quickPrompts: Array<{
        label: string;
        prompt: string;
      }>;
    }
  | {
      cardType: "students-grade-query-card";
      status: "not_found";
      query: string;
      suggestions: Array<{
        label: string;
        prompt: string;
      }>;
    };

export type CounselorOverviewCardData = {
  cardType: "counselor-overview-card";
  summary: {
    totalCounselors: number;
    totalClasses: number;
    totalRelations: number;
    activeCounselors: number;
  };
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
};

export type CounselorClassLoadTopCardData = {
  cardType: "counselor-class-load-top-card";
  totalCounselors: number;
  items: Array<{
    rank: number;
    counselorNo: string;
    counselorName: string;
    classCount: number;
    activeClassCount: number;
    studentCount: number;
  }>;
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
};

export type CounselorStudentLoadTopCardData = {
  cardType: "counselor-student-load-top-card";
  totalCounselors: number;
  items: Array<{
    rank: number;
    counselorNo: string;
    counselorName: string;
    studentCount: number;
    classCount: number;
    activeClassCount: number;
  }>;
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
};

export type CounselorCollegeDistributionCardData = {
  cardType: "counselor-college-distribution-card";
  totalCounselors: number;
  mappedCounselors: number;
  unmappedCounselors: number;
  items: Array<{
    collegeName: string;
    counselorCount: number;
    ratio: number;
  }>;
  quickPrompts: Array<{
    label: string;
    prompt: string;
  }>;
};

export type StudentLookupCardData =
  | {
      cardType: "student-lookup-card";
      status: "found";
      query: string;
      student: {
        studentNo: string;
        name: string;
        collegeName: string;
        majorName: string;
        grade: string;
        className: string;
      };
      counselors: string[];
      consumption: {
        totalAmount: number;
        totalTxnCount: number;
        firstTxnDate: string | null;
        lastTxnDate: string | null;
        dataRangeStart: string | null;
        dataRangeEnd: string | null;
        monthLabel: string;
        yearLabel: string;
        last30DaysAmount: number;
        last30DaysTxnCount: number;
        currentMonthAmount: number;
        currentMonthTxnCount: number;
        currentYearAmount: number;
        currentYearTxnCount: number;
      };
      quickPrompts: Array<{
        label: string;
        prompt: string;
      }>;
    }
  | {
      cardType: "student-lookup-card";
      status: "ambiguous";
      query: string;
      totalMatches: number;
      candidates: Array<{
        studentNo: string;
        name: string;
        collegeName: string;
        grade: string;
        className: string;
        confirmPrompt: string;
      }>;
    }
  | {
      cardType: "student-lookup-card";
      status: "not_found";
      query: string;
      queryType: "studentNo" | "name";
      suggestions: string[];
    };

export type StudentConsumptionRangeCardData = {
  cardType: "student-consumption-range-card";
  studentNo: string;
  studentName: string;
  rangeType: "last30d" | "month" | "year";
  rangeLabel: string;
  range: {
    startDate: string;
    endDate: string;
  };
  dataRange: {
    startDate: string | null;
    endDate: string | null;
  };
  note: string | null;
  summary: {
    totalAmount: number;
    totalTxnCount: number;
    noConsumptionDays: number;
    peakAmount: number;
    avgDailyAmount: number;
  };
  daily: Array<{
    date: string;
    totalAmount: number;
    txnCount: number;
  }>;
  switchPrompts: Array<{
    label: string;
    prompt: string;
  }>;
};

type StudentConditionEvaluation = {
  metricKey: string;
  metricLabel: string;
  operator: string;
  thresholdValue: number;
  actualValue: number;
  passed: boolean;
  summary: string;
};

export type StudentNonCandidateExplainCardData =
  | {
      cardType: "student-non-candidate-explain-card";
      status: "not_found";
      query: string;
      queryType: "studentNo" | "name";
      suggestions: string[];
    }
  | {
      cardType: "student-non-candidate-explain-card";
      status: "ambiguous";
      query: string;
      totalMatches: number;
      candidates: Array<{
        studentNo: string;
        name: string;
        collegeName: string;
        grade: string;
        className: string;
        confirmPrompt: string;
      }>;
    }
  | {
      cardType: "student-non-candidate-explain-card";
      status: "ready";
      query: string;
      student: {
        studentNo: string;
        name: string;
        collegeName: string;
        majorName: string;
        grade: string;
        className: string;
      };
      run: {
        runId: string;
        runNo: string;
        taskName: string;
        statStatus: TaskRunStatus;
        startDate: string;
        endDate: string;
        dayCount: number;
      };
      isCandidate: boolean;
      explanation: {
        summary: string;
        highlights: string[];
      };
      conditions: StudentConditionEvaluation[];
      metrics: {
        totalTxnCount: number;
        totalAmount: number;
        consumeDays: number;
        avgMonthlyTxnCount: number;
        avgDailyAmount: number;
      };
      periodStats: {
        totalAmount: number;
        totalTxnCount: number;
        noConsumptionDays: number;
        peakAmount: number;
        avgDailyAmount: number;
      };
      daily: Array<{
        date: string;
        totalAmount: number;
        txnCount: number;
      }>;
      quickPrompts: Array<{
        label: string;
        prompt: string;
      }>;
    };

export type StudentCandidateDiagnosisData =
  | {
      status: "not_found";
      query: string;
      queryType: "studentNo" | "name";
      suggestions: string[];
    }
  | {
      status: "ambiguous";
      query: string;
      totalMatches: number;
      candidates: Array<{
        studentNo: string;
        name: string;
        collegeName: string;
        grade: string;
        className: string;
        confirmPrompt: string;
      }>;
    }
  | {
      status: "ready";
      query: string;
      student: {
        studentNo: string;
        name: string;
        collegeName: string;
        majorName: string;
        grade: string;
        className: string;
      };
      run: {
        runId: string;
        runNo: string;
        taskName: string;
        statStatus: TaskRunStatus;
        startDate: string;
        endDate: string;
        dayCount: number;
      };
      isCandidate: boolean;
      conclusion: "是" | "否";
      explanation: {
        summary: string;
        highlights: string[];
      };
      conditions: StudentConditionEvaluation[];
      metrics: {
        totalTxnCount: number;
        totalAmount: number;
        consumeDays: number;
        avgMonthlyTxnCount: number;
        avgDailyAmount: number;
      };
      periodStats: {
        totalAmount: number;
        totalTxnCount: number;
        noConsumptionDays: number;
        peakAmount: number;
        avgDailyAmount: number;
      };
    };

export type CollegeCandidateListData =
  | {
      status: "not_found";
      query: string;
      run: {
        runId: string;
        runNo: string;
        taskName: string;
      };
      suggestions: Array<{
        collegeName: string;
        prompt: string;
      }>;
    }
  | {
      status: "ready";
      query: string;
      resolvedCollege: string;
      run: {
        runId: string;
        runNo: string;
        taskName: string;
      };
      page: number;
      pageSize: number;
      total: number;
      totalPages: number;
      summary: {
        candidateCount: number;
        totalStudents: number;
        candidateRatio: number;
      };
      items: Array<{
        studentNo: string;
        name: string;
        grade: string;
        className: string;
        avgDailyAmount: number;
        avgMonthlyTxnCount: number;
        totalTxnCount: number;
        totalAmount: number;
      }>;
      nextPagePrompt: string | null;
    };

function toDecimalNumber(value: Prisma.Decimal | number | string) {
  if (value instanceof Prisma.Decimal) {
    return Number(value.toString());
  }
  return Number(value);
}

function toSeconds(start: Date | null | undefined, end: Date | null | undefined) {
  if (!start || !end) {
    return null;
  }

  return Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000));
}

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function toDateOnlyInShanghai(value: Date) {
  return shanghaiDayKey(value);
}

function toDateWithShanghaiOffset(date: string, isEndOfDay = false) {
  return new Date(`${date}T${isEndOfDay ? "23:59:59.999" : "00:00:00.000"}+08:00`);
}

function parseDateOnly(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

function compareDateOnly(left: string, right: string) {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

function toMonthKeyByShanghai(date: Date) {
  return shanghaiDayKey(date).slice(0, 7);
}

function toMonthStartFromDateOnly(dateOnly: string) {
  const month = dateOnly.slice(0, 7);
  return new Date(`${month}-01T00:00:00.000Z`);
}

function nextMonth(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
}

function daysDiffInclusive(startDate: string, endDate: string) {
  const start = parseDateOnly(startDate);
  const end = parseDateOnly(endDate);
  const days = Math.floor((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  return Math.max(1, days);
}

const STAT_METRIC_LABELS: Record<string, string> = {
  avg_monthly_txn_count: "月均消费笔数",
  avg_daily_amount: "日均消费金额",
  total_txn_count: "区间总笔数",
  total_amount: "区间总金额",
  consume_days: "消费天数",
};

function evaluateCondition(metricValue: number, operator: string, threshold: number) {
  switch (operator) {
    case ">=":
      return metricValue >= threshold;
    case "<=":
      return metricValue <= threshold;
    case ">":
      return metricValue > threshold;
    case "<":
      return metricValue < threshold;
    case "=":
      return Math.abs(metricValue - threshold) < 1e-6;
    default:
      return false;
  }
}

function toRoundedNumber(value: unknown) {
  if (typeof value === "number") {
    return Number(value.toFixed(2));
  }
  if (typeof value === "string") {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Number(numeric.toFixed(2)) : 0;
  }
  if (value instanceof Prisma.Decimal) {
    return Number(Number(value.toString()).toFixed(2));
  }
  return 0;
}

function buildScopedCollegeCodeFilter(collegeCodes?: string[] | null) {
  const normalized = Array.isArray(collegeCodes)
    ? Array.from(new Set(collegeCodes.map((item) => item.trim()).filter(Boolean)))
    : [];
  if (normalized.length === 0) {
    return undefined;
  }
  return {
    in: normalized,
  };
}

function resolvePageLabel(pathname?: string | null) {
  const path = pathname?.trim() ?? "";
  if (path.startsWith("/dashboard/students")) {
    return "学生列表";
  }
  if (path.startsWith("/dashboard/counselor-classes")) {
    return "辅导员带班信息";
  }
  if (path.startsWith("/dashboard/runs/")) {
    return "执行批次详情";
  }
  if (path.startsWith("/dashboard/runs")) {
    return "执行批次列表";
  }
  if (path.startsWith("/dashboard/card-transactions")) {
    return "一卡通消费";
  }
  if (path.startsWith("/dashboard/overview")) {
    return "系统总览";
  }
  return "当前页面";
}

function buildPageQuickPrompts(input: {
  pathname?: string | null;
  runId?: string | null;
  studentNo?: string | null;
}) {
  const path = input.pathname?.trim() ?? "";
  const runId = input.runId?.trim() ?? "";
  const studentNo = input.studentNo?.trim() ?? "";

  if (path.startsWith("/dashboard/students")) {
    return [
      { label: "学院名单", prompt: "查看信息学院有哪些隐形贫困生" },
      { label: "学生判定", prompt: "某同学是隐形贫困生吗" },
      { label: "查询学生详情", prompt: "查询某同学的学生详情" },
    ];
  }

  if (path.startsWith("/dashboard/counselor-classes")) {
    return [
      { label: "学院名单", prompt: "查看信息学院有哪些隐形贫困生" },
      { label: "学生判定", prompt: "某同学是隐形贫困生吗" },
      { label: "查询学生详情", prompt: "查询某同学的学生详情" },
    ];
  }

  if (path.startsWith("/dashboard/card-transactions")) {
    return [
      { label: "学院名单", prompt: "查看信息学院有哪些隐形贫困生" },
      { label: "学生判定", prompt: "某同学是隐形贫困生吗" },
      { label: "查询学生详情", prompt: "查询某同学的学生详情" },
    ];
  }

  if (runId) {
    return [
      { label: "学院名单", prompt: "查看信息学院有哪些隐形贫困生" },
      { label: "学生判定", prompt: "某同学是隐形贫困生吗" },
      { label: "当前批次下载", prompt: `给我批次 ${runId} 的下载入口` },
    ];
  }

  if (studentNo) {
    return [
      { label: "学号详情", prompt: `查看学号 ${studentNo} 的学生详情` },
      { label: "近30天消费", prompt: `查看学号 ${studentNo} 过去30天消费情况` },
      { label: "未纳入原因", prompt: `为什么学号 ${studentNo} 未被纳入资助关注` },
    ];
  }

  if (path.startsWith("/dashboard/runs")) {
    return [
      { label: "学院名单", prompt: "查看信息学院有哪些隐形贫困生" },
      { label: "学生判定", prompt: "某同学是隐形贫困生吗" },
      { label: "查询学生详情", prompt: "查询某同学的学生详情" },
    ];
  }

  return [
    { label: "学院名单", prompt: "查看信息学院有哪些隐形贫困生" },
    { label: "学生判定", prompt: "某同学是隐形贫困生吗" },
    { label: "查询学生详情", prompt: "查询某同学的学生详情" },
  ];
}

async function getRawTransactionDateRange() {
  const aggregate = await prisma.cardTransaction.aggregate({
    _min: {
      txnTime: true,
    },
    _max: {
      txnTime: true,
    },
  });

  return {
    startDate: aggregate._min.txnTime ? shanghaiDayKey(aggregate._min.txnTime) : null,
    endDate: aggregate._max.txnTime ? shanghaiDayKey(aggregate._max.txnTime) : null,
  };
}

async function resolveRun(runId?: bigint | null) {
  if (runId) {
    return prisma.statTaskRun.findUnique({
      where: {
        id: runId,
      },
      select: {
        id: true,
        runNo: true,
        status: true,
        startedAt: true,
        finishedAt: true,
        task: {
          select: {
            taskName: true,
            startDate: true,
            endDate: true,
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
      },
    });
  }

  return prisma.statTaskRun.findFirst({
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      runNo: true,
      status: true,
      startedAt: true,
      finishedAt: true,
      task: {
        select: {
          taskName: true,
          startDate: true,
          endDate: true,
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
    },
  });
}

async function resolveRunWithRule(runId?: bigint | null) {
  if (runId) {
    return prisma.statTaskRun.findUnique({
      where: {
        id: runId,
      },
      select: {
        id: true,
        runNo: true,
        status: true,
        task: {
          select: {
            taskName: true,
            startDate: true,
            endDate: true,
            rule: {
              select: {
                name: true,
                conditions: {
                  select: {
                    metricKey: true,
                    operator: true,
                    thresholdValue: true,
                    logicGroup: true,
                  },
                  orderBy: {
                    id: "asc",
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  return prisma.statTaskRun.findFirst({
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      runNo: true,
      status: true,
      task: {
        select: {
          taskName: true,
          startDate: true,
          endDate: true,
          rule: {
            select: {
              name: true,
              conditions: {
                select: {
                  metricKey: true,
                  operator: true,
                  thresholdValue: true,
                  logicGroup: true,
                },
                orderBy: {
                  id: "asc",
                },
              },
            },
          },
        },
      },
    },
  });
}

function buildMetricSnapshotFromResult(result: {
  totalTxnCount: number;
  totalAmount: Prisma.Decimal;
  consumeDays: number;
  avgMonthlyTxnCount: Prisma.Decimal;
  avgDailyAmount: Prisma.Decimal;
}) {
  return {
    avg_monthly_txn_count: toRoundedNumber(result.avgMonthlyTxnCount),
    avg_daily_amount: toRoundedNumber(result.avgDailyAmount),
    total_txn_count: toRoundedNumber(result.totalTxnCount),
    total_amount: toRoundedNumber(result.totalAmount),
    consume_days: toRoundedNumber(result.consumeDays),
  };
}

function normalizeConditionEvaluations(input: {
  conditionChecks: Prisma.JsonValue | null;
  conditions: Array<{
    metricKey: string;
    operator: string;
    thresholdValue: Prisma.Decimal;
    logicGroup: string;
  }>;
  metricSnapshot: Record<string, number>;
  windowDays: number;
}): StudentConditionEvaluation[] {
  const fromSnapshot: StudentConditionEvaluation[] = input.conditions.map((condition) => {
    const thresholdOriginal = toRoundedNumber(condition.thresholdValue);
    const conversionApplied = shouldConvertMetricThreshold(condition.metricKey);
    const thresholdValue = conversionApplied
      ? toRoundedNumber(convertMonthlyThresholdByWindow(thresholdOriginal, input.windowDays))
      : thresholdOriginal;
    const actualValue = conversionApplied
      ? input.metricSnapshot.total_txn_count ?? 0
      : input.metricSnapshot[condition.metricKey] ?? 0;
    const passed = evaluateCondition(actualValue, condition.operator, thresholdValue);
    const metricLabel = STAT_METRIC_LABELS[condition.metricKey] ?? condition.metricKey;
    const summary = conversionApplied
      ? `${metricLabel}（区间总笔数）${actualValue} ${condition.operator} ${thresholdValue}（原月均阈值 ${thresholdOriginal}）`
      : `${metricLabel}${actualValue} ${condition.operator} ${thresholdValue}`;

    return {
      metricKey: condition.metricKey,
      metricLabel,
      operator: condition.operator,
      thresholdValue,
      actualValue,
      passed,
      summary,
    };
  });

  if (!Array.isArray(input.conditionChecks)) {
    return fromSnapshot;
  }

  const normalizedByMetric = new Map(fromSnapshot.map((item) => [item.metricKey, item]));

  for (const row of input.conditionChecks) {
    if (!row || typeof row !== "object") {
      continue;
    }
    const item = row as Record<string, unknown>;
    const metricKey = typeof item.metricKey === "string" ? item.metricKey : null;
    if (!metricKey) {
      continue;
    }
    const fallback = normalizedByMetric.get(metricKey);
    normalizedByMetric.set(metricKey, {
      metricKey,
      metricLabel:
        (typeof item.metricLabel === "string" && item.metricLabel.trim()) ||
        fallback?.metricLabel ||
        STAT_METRIC_LABELS[metricKey] ||
        metricKey,
      operator: (typeof item.operator === "string" && item.operator.trim()) || fallback?.operator || ">=",
      thresholdValue:
        typeof item.thresholdValueConverted === "number"
          ? toRoundedNumber(item.thresholdValueConverted)
          : typeof item.thresholdValueOriginal === "number"
            ? toRoundedNumber(item.thresholdValueOriginal)
            : fallback?.thresholdValue ?? 0,
      actualValue:
        typeof item.actualValue === "number"
          ? toRoundedNumber(item.actualValue)
          : fallback?.actualValue ?? 0,
      passed: typeof item.passed === "boolean" ? item.passed : fallback?.passed ?? false,
      summary:
        (typeof item.summary === "string" && item.summary.trim()) ||
        fallback?.summary ||
        `${STAT_METRIC_LABELS[metricKey] ?? metricKey} 判定完成`,
    });
  }

  return input.conditions
    .map((condition) => normalizedByMetric.get(condition.metricKey))
    .filter((item): item is StudentConditionEvaluation => Boolean(item));
}

function buildNonCandidateNarrative(input: {
  isCandidate: boolean;
  selectionReason: Prisma.JsonValue | null;
  conditionEvaluations: StudentConditionEvaluation[];
  logicGroup: string;
}) {
  const parsedReason =
    input.selectionReason && typeof input.selectionReason === "object"
      ? (input.selectionReason as {
          summary?: unknown;
          highlights?: unknown;
        })
      : null;
  const reasonSummary =
    parsedReason && typeof parsedReason.summary === "string" ? parsedReason.summary.trim() : "";
  const highlightsFromReason = Array.isArray(parsedReason?.highlights)
    ? parsedReason.highlights
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .map((item) => item.trim())
    : [];
  const failed = input.conditionEvaluations.filter((item) => !item.passed);
  const passed = input.conditionEvaluations.filter((item) => item.passed);

  if (input.isCandidate) {
    const highlights = highlightsFromReason.length > 0 ? highlightsFromReason : passed.slice(0, 3).map((item) => item.summary);
    const summary =
      reasonSummary ||
      `该学生在最新统计周期中满足规则条件（${input.logicGroup}），已命中资助关注候选。`;
    return { summary, highlights };
  }

  const highlights = highlightsFromReason.length > 0 ? highlightsFromReason : failed.slice(0, 3).map((item) => item.summary);
  const summary =
    reasonSummary ||
    `该学生在最新统计周期内未命中资助认定规则（${input.logicGroup}），主要是关键条件未达标。`;
  return { summary, highlights };
}

export async function resolveContextRunId(runIdText?: string | null) {
  const trimmed = runIdText?.trim();
  if (trimmed) {
    try {
      return BigInt(trimmed);
    } catch {
      return null;
    }
  }

  const latest = await prisma.statTaskRun.findFirst({
    select: {
      id: true,
    },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
  });

  return latest?.id ?? null;
}

export async function buildRunSummaryCard(
  runId?: bigint | null,
  options?: {
    collegeCodes?: string[] | null;
  }
): Promise<RunSummaryCardData | null> {
  const run = await resolveRun(runId);
  if (!run) {
    return null;
  }

  const scopedCollegeCodeFilter = buildScopedCollegeCodeFilter(options?.collegeCodes);

  const candidateCount = await prisma.statTaskResult.count({
    where: {
      runId: run.id,
      isCandidate: true,
      student: scopedCollegeCodeFilter
        ? {
            collegeCode: scopedCollegeCodeFilter,
          }
        : undefined,
    },
  });

  const aiStatus = run.aiReport?.status ?? "NOT_STARTED";
  const statDurationSeconds = toSeconds(run.startedAt, run.finishedAt);
  const aiDurationSeconds = toSeconds(run.aiReport?.startedAt, run.aiReport?.finishedAt);
  const totalDurationSeconds =
    statDurationSeconds === null && aiDurationSeconds === null
      ? null
      : (statDurationSeconds ?? 0) + (aiDurationSeconds ?? 0);
  const candidateAvailable = candidateCount > 0;
  const reportReady =
    (run.aiReport?.status === RunAiReportStatus.SUCCESS ||
      run.aiReport?.status === RunAiReportStatus.PARTIAL) &&
    Boolean(run.aiReport?.reportText?.trim());
  const candidateUrl = candidateAvailable
    ? `/api/stat/runs/${run.id.toString()}/candidate-export`
    : null;
  const reportUrl = reportReady ? `/api/stat/runs/${run.id.toString()}/ai-report/docx` : null;

  return {
    cardType: "run-summary-card",
    runId: run.id.toString(),
    runNo: run.runNo,
    taskName: run.task.taskName,
    statStatus: run.status,
    aiStatus,
    candidateCount,
    startedAt: run.startedAt?.toISOString() ?? null,
    finishedAt: (run.aiReport?.finishedAt ?? run.finishedAt)?.toISOString() ?? null,
    statDurationSeconds,
    aiDurationSeconds,
    totalDurationSeconds,
    candidate: {
      available: candidateAvailable,
      url: candidateUrl,
      reason: candidateAvailable ? null : "匹配学生为 0，无法下载名单。",
    },
    report: {
      available: reportReady,
      url: reportUrl,
      reason: reportReady ? null : "AI 汇总尚未完成，暂不可下载报告。",
    },
    quickPrompts: [
      {
        label: "最新名单下载",
        prompt: "给我最新批次名单下载入口",
      },
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
      },
      {
        label: "未纳入原因",
        prompt: "为什么某同学未被纳入资助关注",
      },
    ],
    jsonRenderSpec: {
      root: "root",
      elements: {
        root: {
          type: "ToolCard",
          props: {
            title: `批次 #${run.runNo} · ${run.task.taskName}`,
            description: `统计状态 ${run.status}，AI 状态 ${aiStatus}`,
            status: run.status === TaskRunStatus.SUCCESS ? "已完成" : "处理中",
            metrics: [
              { label: "匹配学生数", value: String(candidateCount) },
              { label: "统计耗时", value: statDurationSeconds === null ? "-" : `${statDurationSeconds} 秒` },
              { label: "AI耗时", value: aiDurationSeconds === null ? "-" : `${aiDurationSeconds} 秒` },
              { label: "总耗时", value: totalDurationSeconds === null ? "-" : `${totalDurationSeconds} 秒` },
            ],
            actions: [
              {
                label: "下载资助认定名单",
                href: candidateUrl ?? "#",
                disabled: !candidateAvailable,
              },
              {
                label: "下载详细分析报告",
                href: reportUrl ?? "#",
                disabled: !reportReady,
              },
              {
                label: "查看批次详情",
                href: `/dashboard/runs/${run.id.toString()}`,
              },
            ],
          },
        },
      },
    },
  };
}

export async function buildRunCandidateStructureCard(
  runId?: bigint | null,
  options?: {
    collegeCodes?: string[] | null;
  }
): Promise<RunCandidateStructureCardData | null> {
  const run = await resolveRun(runId);
  if (!run) {
    return null;
  }

  const scopedCollegeCodeFilter = buildScopedCollegeCodeFilter(options?.collegeCodes);

  const rows = await prisma.statTaskResult.findMany({
    where: {
      runId: run.id,
      isCandidate: true,
      student: scopedCollegeCodeFilter
        ? {
            collegeCode: scopedCollegeCodeFilter,
          }
        : undefined,
    },
    select: {
      student: {
        select: {
          grade: true,
          collegeName: true,
        },
      },
    },
  });

  const candidateCount = rows.length;
  const gradeMap = new Map<string, number>();
  const collegeMap = new Map<string, number>();

  for (const row of rows) {
    const grade = row.student.grade?.trim() || "未知年级";
    const collegeName = row.student.collegeName?.trim() || "未知学院";
    gradeMap.set(grade, (gradeMap.get(grade) ?? 0) + 1);
    collegeMap.set(collegeName, (collegeMap.get(collegeName) ?? 0) + 1);
  }

  const gradeDistribution = Array.from(gradeMap.entries())
    .map(([grade, count]) => ({
      grade,
      count,
      ratio: candidateCount > 0 ? Number(((count / candidateCount) * 100).toFixed(2)) : 0,
    }))
    .sort((left, right) => right.count - left.count);

  const collegeDistribution = Array.from(collegeMap.entries())
    .map(([collegeName, count]) => ({
      collegeName,
      count,
      ratio: candidateCount > 0 ? Number(((count / candidateCount) * 100).toFixed(2)) : 0,
    }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 10);

  return {
    cardType: "run-candidate-structure-card",
    runId: run.id.toString(),
    runNo: run.runNo,
    taskName: run.task.taskName,
    candidateCount,
    gradeDistribution,
    collegeDistribution,
    quickPrompts: [
      {
        label: "当前批次状态",
        prompt: "查看当前批次状态和进度",
      },
      {
        label: "当前批次下载",
        prompt: "给我当前批次下载入口",
      },
      {
        label: "查看总结报告",
        prompt: "查看总结报告",
      },
    ],
  };
}

export async function buildDownloadActionsCard(
  runId?: bigint | null,
  options?: {
    collegeCodes?: string[] | null;
  }
): Promise<DownloadActionsCardData | null> {
  const run = await resolveRun(runId);
  if (!run) {
    return null;
  }

  const scopedCollegeCodeFilter = buildScopedCollegeCodeFilter(options?.collegeCodes);

  const candidateCount = await prisma.statTaskResult.count({
    where: {
      runId: run.id,
      isCandidate: true,
      student: scopedCollegeCodeFilter
        ? {
            collegeCode: scopedCollegeCodeFilter,
          }
        : undefined,
    },
  });

  const candidateAvailable = candidateCount > 0;
  const reportReady =
    (run.aiReport?.status === RunAiReportStatus.SUCCESS ||
      run.aiReport?.status === RunAiReportStatus.PARTIAL) &&
    Boolean(run.aiReport?.reportText?.trim());

  const candidateUrl = candidateAvailable
    ? `/api/stat/runs/${run.id.toString()}/candidate-export`
    : null;
  const reportUrl = reportReady ? `/api/stat/runs/${run.id.toString()}/ai-report/docx` : null;

  return {
    cardType: "download-actions-card",
    runId: run.id.toString(),
    runNo: run.runNo,
    taskName: run.task.taskName,
    candidate: {
      available: candidateAvailable,
      url: candidateUrl,
      reason: candidateAvailable ? null : "匹配学生为 0，无法下载名单。",
    },
    report: {
      available: reportReady,
      url: reportUrl,
      reason: reportReady ? null : "AI 汇总尚未完成，暂不可下载报告。",
    },
    quickPrompts: [
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
      },
      {
        label: "未纳入原因",
        prompt: "为什么某同学未被纳入资助关注",
      },
    ],
    jsonRenderSpec: {
      root: "root",
      elements: {
        root: {
          type: "ToolCard",
          props: {
            title: `批次 #${run.runNo} 文件下载`,
            description: run.task.taskName,
            status: reportReady ? "可下载" : "部分可下载",
            metrics: [
              { label: "候选名单", value: candidateAvailable ? "可下载" : "不可下载" },
              { label: "总结报告", value: reportReady ? "可下载" : "不可下载" },
            ],
            actions: [
              {
                label: "下载候选名单 CSV",
                href: candidateUrl ?? "#",
                disabled: !candidateAvailable,
              },
              {
                label: "下载总结报告 DOCX",
                href: reportUrl ?? "#",
                disabled: !reportReady,
              },
            ],
          },
        },
      },
    },
  };
}

export async function buildStudentTrendChartCard(input: {
  runId?: bigint | null;
  studentNo: string;
  collegeCodes?: string[] | null;
}): Promise<StudentTrendChartCardData | null> {
  const normalizedStudentNo = input.studentNo.trim();
  if (!normalizedStudentNo) {
    return null;
  }

  const run = await resolveRun(input.runId);
  if (!run) {
    return null;
  }

  const scopedCollegeCodeFilter = buildScopedCollegeCodeFilter(input.collegeCodes);

  const runResult = await prisma.statTaskResult.findFirst({
    where: {
      runId: run.id,
      studentNo: normalizedStudentNo,
      student: scopedCollegeCodeFilter
        ? {
            collegeCode: scopedCollegeCodeFilter,
          }
        : undefined,
    },
    select: {
      studentNo: true,
      student: {
        select: {
          name: true,
        },
      },
    },
  });

  if (!runResult) {
    return null;
  }

  const transactions = await prisma.cardTransaction.findMany({
    where: {
      studentNo: normalizedStudentNo,
      txnTime: {
        gte: startOfShanghaiDay(run.task.startDate),
        lte: endOfShanghaiDay(run.task.endDate),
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

  const dailyMap = new Map<
    string,
    {
      totalAmount: number;
      txnCount: number;
    }
  >();

  for (const transaction of transactions) {
    const day = shanghaiDayKey(transaction.txnTime);
    const amount = toDecimalNumber(transaction.amount);
    const current = dailyMap.get(day) ?? { totalAmount: 0, txnCount: 0 };
    current.totalAmount += amount;
    current.txnCount += 1;
    dailyMap.set(day, current);
  }

  const start = run.task.startDate.toISOString().slice(0, 10);
  const end = run.task.endDate.toISOString().slice(0, 10);
  const cursor = new Date(`${start}T00:00:00.000Z`);
  const endDate = new Date(`${end}T00:00:00.000Z`);

  const daily: StudentTrendChartCardData["daily"] = [];
  while (cursor <= endDate) {
    const key = cursor.toISOString().slice(0, 10);
    const aggregate = dailyMap.get(key);
    daily.push({
      date: key,
      totalAmount: Number((aggregate?.totalAmount ?? 0).toFixed(2)),
      txnCount: aggregate?.txnCount ?? 0,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  const totalAmount = Number(
    daily.reduce((sum, row) => sum + row.totalAmount, 0).toFixed(2)
  );
  const totalTxnCount = daily.reduce((sum, row) => sum + row.txnCount, 0);
  const noConsumptionDays = daily.filter((row) => row.totalAmount <= 0).length;
  const peakAmount = daily.reduce((max, row) => Math.max(max, row.totalAmount), 0);

  return {
    cardType: "student-trend-chart-card",
    runId: run.id.toString(),
    runNo: run.runNo,
    studentNo: runResult.studentNo,
    studentName: runResult.student.name,
    range: {
      startDate: start,
      endDate: end,
    },
    summary: {
      totalTxnCount,
      totalAmount,
      noConsumptionDays,
      peakAmount: Number(peakAmount.toFixed(2)),
    },
    daily,
  };
}

export async function buildTransactionsMonthlyTrendCard(): Promise<TransactionsMonthlyTrendCardData> {
  const dataRange = await getRawTransactionDateRange();

  if (!dataRange.startDate || !dataRange.endDate) {
    return {
      cardType: "transactions-monthly-trend-card",
      dataRange,
      monthly: [],
      summary: {
        monthCount: 0,
        totalTxnCount: 0,
        totalAmount: 0,
        avgMonthlyAmount: 0,
        peakMonth: null,
        peakMonthAmount: 0,
      },
      quickPrompts: [
        {
          label: "查询学生详情",
          prompt: "查询某同学的学生详情",
        },
        {
          label: "最新名单下载",
          prompt: "给我最新批次名单下载入口",
        },
      ],
    };
  }

  const txnTypeSql = Prisma.join(VALID_TXN_TYPES.map((item) => Prisma.sql`${item}`));
  const rows = await prisma.$queryRaw<
    Array<{
      month_start: Date;
      txn_count: bigint;
      total_amount: Prisma.Decimal | number;
    }>
  >(Prisma.sql`
    SELECT
      date_trunc('month', txn_time) AS month_start,
      COUNT(*)::bigint AS txn_count,
      COALESCE(SUM(amount), 0)::numeric AS total_amount
    FROM card_transactions
    WHERE txn_status = 'SUCCESS'
      AND amount > 0
      AND txn_type IN (${txnTypeSql})
    GROUP BY date_trunc('month', txn_time)
    ORDER BY month_start ASC
  `);

  const monthMap = new Map<
    string,
    {
      txnCount: number;
      totalAmount: number;
    }
  >();

  for (const row of rows) {
    const month = toMonthKeyByShanghai(row.month_start);
    monthMap.set(month, {
      txnCount: Number(row.txn_count),
      totalAmount: Number(toDecimalNumber(row.total_amount).toFixed(2)),
    });
  }

  const monthly: TransactionsMonthlyTrendCardData["monthly"] = [];
  let cursor = toMonthStartFromDateOnly(dataRange.startDate);
  const endMonth = toMonthStartFromDateOnly(dataRange.endDate);

  while (cursor <= endMonth) {
    const month = cursor.toISOString().slice(0, 7);
    const current = monthMap.get(month);
    monthly.push({
      month,
      txnCount: current?.txnCount ?? 0,
      totalAmount: Number((current?.totalAmount ?? 0).toFixed(2)),
    });
    cursor = nextMonth(cursor);
  }

  const totalTxnCount = monthly.reduce((sum, item) => sum + item.txnCount, 0);
  const totalAmount = Number(monthly.reduce((sum, item) => sum + item.totalAmount, 0).toFixed(2));
  const avgMonthlyAmount = monthly.length > 0 ? Number((totalAmount / monthly.length).toFixed(2)) : 0;
  const peakItem =
    monthly.length > 0
      ? monthly.reduce((max, item) => (item.totalAmount > max.totalAmount ? item : max), monthly[0])
      : null;

  return {
    cardType: "transactions-monthly-trend-card",
    dataRange,
    monthly,
    summary: {
      monthCount: monthly.length,
      totalTxnCount,
      totalAmount,
      avgMonthlyAmount,
      peakMonth: peakItem?.month ?? null,
      peakMonthAmount: peakItem?.totalAmount ?? 0,
    },
    quickPrompts: [
      {
        label: "近30天消费",
        prompt: "查看某同学过去30天消费情况",
      },
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
      },
      {
        label: "最新名单下载",
        prompt: "给我最新批次名单下载入口",
      },
    ],
  };
}

export async function buildTransactionsDataRangeCard(): Promise<TransactionsDataRangeCardData> {
  const [dataRange, aggregate] = await Promise.all([
    getRawTransactionDateRange(),
    prisma.cardTransaction.aggregate({
      where: {
        txnStatus: TxnStatus.SUCCESS,
        amount: {
          gt: new Prisma.Decimal(0),
        },
        txnType: {
          in: [...VALID_TXN_TYPES],
        },
      },
      _count: {
        _all: true,
      },
      _sum: {
        amount: true,
      },
    }),
  ]);

  return {
    cardType: "transactions-data-range-card",
    dataRange: {
      startDate: dataRange.startDate,
      endDate: dataRange.endDate,
    },
    summary: {
      totalTxnCount: aggregate._count._all,
      totalAmount: Number(toDecimalNumber(aggregate._sum.amount ?? 0).toFixed(2)),
      cutoffDate: dataRange.endDate,
    },
    quickPrompts: [
      {
        label: "近30天消费",
        prompt: "查看某同学过去30天消费情况",
      },
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
      },
      {
        label: "最新名单下载",
        prompt: "给我最新批次名单下载入口",
      },
    ],
  };
}

export async function buildStudentsOverviewCard(): Promise<StudentsOverviewCardData> {
  const [totalStudents, gradeRows, collegeDistinctRows, collegeRows, rawDataRange] = await Promise.all([
    prisma.student.count(),
    prisma.student.groupBy({
      by: ["grade"],
      orderBy: {
        grade: "asc",
      },
      _count: {
        _all: true,
      },
    }),
    prisma.student.findMany({
      distinct: ["collegeName"],
      select: {
        collegeName: true,
      },
    }),
    prisma.student.groupBy({
      by: ["collegeName"],
      _count: {
        collegeName: true,
      },
      orderBy: {
        _count: {
          collegeName: "desc",
        },
      },
      take: 8,
    }),
    getRawTransactionDateRange(),
  ]);

  const topColleges = collegeRows.map((item) => {
    const count =
      typeof item._count === "object" &&
      item._count &&
      "collegeName" in item._count &&
      typeof item._count.collegeName === "number"
        ? item._count.collegeName
        : 0;
    return {
      collegeName: item.collegeName,
      count,
      ratio: totalStudents > 0 ? Number(((count / totalStudents) * 100).toFixed(2)) : 0,
    };
  });

  return {
    cardType: "students-overview-card",
    totalStudents,
    totalColleges: collegeDistinctRows.length,
    totalGrades: gradeRows.length,
    dataRange: rawDataRange,
    topColleges,
    quickPrompts: [
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
      },
      {
        label: "未纳入原因",
        prompt: "为什么某同学未被纳入资助关注",
      },
      {
        label: "最新名单下载",
        prompt: "给我最新批次名单下载入口",
      },
    ],
  };
}

export async function buildStudentsCollegeDistributionCard(
  topN = 12
): Promise<StudentsCollegeDistributionCardData> {
  const safeTopN = Number.isFinite(topN) ? Math.max(3, Math.min(20, Math.round(topN))) : 12;
  const [totalStudents, groupedRows] = await prisma.$transaction([
    prisma.student.count(),
    prisma.student.groupBy({
      by: ["collegeName"],
      _count: {
        collegeName: true,
      },
      orderBy: {
        _count: {
          collegeName: "desc",
        },
      },
      take: safeTopN,
    }),
  ]);

  const items = groupedRows.map((item) => {
    const count =
      typeof item._count === "object" &&
      item._count &&
      "collegeName" in item._count &&
      typeof item._count.collegeName === "number"
        ? item._count.collegeName
        : 0;
    return {
      collegeName: item.collegeName,
      count,
      ratio: totalStudents > 0 ? Number(((count / totalStudents) * 100).toFixed(2)) : 0,
    };
  });

  return {
    cardType: "students-college-distribution-card",
    totalStudents,
    items,
  };
}

function normalizeCollegeQueryInput(raw: string | null | undefined) {
  const source = (raw ?? "").trim();
  if (!source) {
    return null;
  }

  const directMatch = source.match(/([一-龥A-Za-z0-9]{2,24}学院)/u);
  if (directMatch?.[1]) {
    return directMatch[1].trim();
  }

  const cleaned = source
    .replace(/^(查询|查看|统计|分析|检索)/u, "")
    .replace(/(学生|人数|情况|占比|比例|分布|详情|信息)$/u, "")
    .trim();

  return cleaned || null;
}

export async function buildStudentsCollegeQueryCard(
  rawCollegeInput?: string | null
): Promise<StudentsCollegeQueryCardData> {
  const query = normalizeCollegeQueryInput(rawCollegeInput) ?? "";
  const [totalStudents, collegeRows] = await prisma.$transaction([
    prisma.student.count(),
    prisma.student.groupBy({
      by: ["collegeName"],
      _count: {
        collegeName: true,
      },
      orderBy: {
        _count: {
          collegeName: "desc",
        },
      },
      take: 100,
    }),
  ]);

  const normalizedRows = collegeRows
    .map((row) => {
      const count =
        typeof row._count === "object" &&
        row._count &&
        "collegeName" in row._count &&
        typeof row._count.collegeName === "number"
          ? row._count.collegeName
          : 0;
      return {
        collegeName: row.collegeName.trim(),
        count,
      };
    })
    .filter((row) => row.collegeName.length > 0);

  const buildSuggestions = (rows: Array<{ collegeName: string }>) =>
    rows.slice(0, 3).map((item) => ({
      label: `查看${item.collegeName}情况`,
      prompt: `查看${item.collegeName}学生情况`,
    }));

  if (!query) {
    return {
      cardType: "students-college-query-card",
      status: "not_found",
      query: "",
      suggestions:
        buildSuggestions(normalizedRows).length > 0
          ? buildSuggestions(normalizedRows)
          : [
              {
                label: "查询学生详情",
                prompt: "查询某同学的学生详情",
              },
              {
                label: "最新名单下载",
                prompt: "给我最新批次名单下载入口",
              },
            ],
    };
  }

  const exact = normalizedRows.find(
    (row) =>
      row.collegeName.localeCompare(query, "zh-Hans-CN", {
        sensitivity: "base",
      }) === 0
  );
  const partialMatches = normalizedRows.filter(
    (row) =>
      row.collegeName.includes(query) ||
      query.includes(row.collegeName) ||
      row.collegeName.replace(/学院/g, "").includes(query.replace(/学院/g, ""))
  );
  const resolved = exact ?? partialMatches[0] ?? null;

  if (!resolved) {
    return {
      cardType: "students-college-query-card",
      status: "not_found",
      query,
      suggestions:
        buildSuggestions(normalizedRows).length > 0
          ? buildSuggestions(normalizedRows)
          : [
              {
                label: "查询学生详情",
                prompt: "查询某同学的学生详情",
              },
            ],
    };
  }

  const [totalInCollege, gradeRows] = await prisma.$transaction([
    prisma.student.count({
      where: {
        collegeName: resolved.collegeName,
      },
    }),
    prisma.student.groupBy({
      by: ["grade"],
      where: {
        collegeName: resolved.collegeName,
      },
      _count: {
        grade: true,
      },
      orderBy: {
        _count: {
          grade: "desc",
        },
      },
      take: 8,
    }),
  ]);

  const gradeDistribution = gradeRows
    .map((row) => {
      const count =
        typeof row._count === "object" &&
        row._count &&
        "grade" in row._count &&
        typeof row._count.grade === "number"
          ? row._count.grade
          : 0;
      return {
        grade: row.grade.trim() || "未知年级",
        count,
        ratioInCollege: totalInCollege > 0 ? Number(((count / totalInCollege) * 100).toFixed(2)) : 0,
      };
    })
    .sort((left, right) => right.count - left.count);

  return {
    cardType: "students-college-query-card",
    status: "found",
    query,
    resolvedCollege: resolved.collegeName,
    totalStudents,
    totalInCollege,
    ratio: totalStudents > 0 ? Number(((totalInCollege / totalStudents) * 100).toFixed(2)) : 0,
    gradeDistribution,
    quickPrompts: [
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
      },
      {
        label: "未纳入原因",
        prompt: "为什么某同学未被纳入资助关注",
      },
      {
        label: "最新名单下载",
        prompt: "给我最新批次名单下载入口",
      },
    ].slice(0, 3),
  };
}

export async function buildStudentsGradeDistributionCard(
  topN = 10
): Promise<StudentsGradeDistributionCardData> {
  const safeTopN = Number.isFinite(topN) ? Math.max(3, Math.min(20, Math.round(topN))) : 10;
  const [totalStudents, gradeRows] = await prisma.$transaction([
    prisma.student.count(),
    prisma.student.groupBy({
      by: ["grade"],
      _count: {
        grade: true,
      },
      orderBy: {
        _count: {
          grade: "desc",
        },
      },
      take: safeTopN,
    }),
  ]);

  const rows = gradeRows
    .filter((row) => row.grade.trim().length > 0)
    .map((row) => {
      const count =
        typeof row._count === "object" &&
        row._count &&
        "grade" in row._count &&
        typeof row._count.grade === "number"
          ? row._count.grade
          : 0;
      return {
        grade: row.grade,
        count,
        ratio: totalStudents > 0 ? Number(((count / totalStudents) * 100).toFixed(2)) : 0,
      };
    });

  const quickPrompts = [
    {
      label: "查询学生详情",
      prompt: "查询某同学的学生详情",
    },
    {
      label: "未纳入原因",
      prompt: "为什么某同学未被纳入资助关注",
    },
    {
      label: "最新名单下载",
      prompt: "给我最新批次名单下载入口",
    },
  ].slice(0, 3);

  return {
    cardType: "students-grade-distribution-card",
    totalStudents,
    items: rows,
    quickPrompts,
  };
}

function normalizeGradeQueryInput(raw: string | null | undefined) {
  const source = (raw ?? "").trim();
  if (!source) {
    return null;
  }

  const matched = source.match(/(20\d{2}|\d{2})\s*级?/);
  if (matched?.[1]) {
    return matched[1];
  }

  return source;
}

function buildGradeSearchTokens(rawGrade: string) {
  const value = rawGrade.trim();
  if (!value) {
    return [] as string[];
  }

  if (/^\d{2}$/.test(value)) {
    return [value, `20${value}`];
  }

  if (/^20\d{2}$/.test(value)) {
    return [value, value.slice(2)];
  }

  return [value];
}

function toGradePromptLabel(grade: string) {
  const trimmed = grade.trim();
  if (/^\d{2}$/.test(trimmed)) {
    return `${trimmed}级`;
  }
  if (/^20\d{2}$/.test(trimmed)) {
    return `${trimmed.slice(2)}级`;
  }
  return trimmed.endsWith("级") ? trimmed : `${trimmed}级`;
}

export async function buildStudentsGradeQueryCard(
  rawGradeInput?: string | null
): Promise<StudentsGradeQueryCardData> {
  const normalizedInput = normalizeGradeQueryInput(rawGradeInput);
  const [totalStudents, gradeRows] = await prisma.$transaction([
    prisma.student.count(),
    prisma.student.groupBy({
      by: ["grade"],
      _count: {
        grade: true,
      },
      orderBy: {
        grade: "desc",
      },
    }),
  ]);

  const nonEmptyGradeRows = gradeRows.filter((row) => row.grade.trim().length > 0);
  const fallbackSuggestions = nonEmptyGradeRows.slice(0, 3).map((row) => ({
    label: `查看${toGradePromptLabel(row.grade)}情况`,
    prompt: `查看${toGradePromptLabel(row.grade)}学生情况`,
  }));

  if (!normalizedInput) {
    return {
      cardType: "students-grade-query-card",
      status: "not_found",
      query: "",
      suggestions:
        fallbackSuggestions.length > 0
          ? fallbackSuggestions
          : [
              {
                label: "查询学生详情",
                prompt: "查询某同学的学生详情",
              },
              {
                label: "最新名单下载",
                prompt: "给我最新批次名单下载入口",
              },
            ],
    };
  }

  const searchTokens = buildGradeSearchTokens(normalizedInput);
  const matchedRows = nonEmptyGradeRows.filter((row) =>
    searchTokens.some((token) => row.grade.includes(token))
  );

  if (matchedRows.length === 0) {
    return {
      cardType: "students-grade-query-card",
      status: "not_found",
      query: normalizedInput,
      suggestions:
        fallbackSuggestions.length > 0
          ? fallbackSuggestions
          : [
              {
                label: "查询学生详情",
                prompt: "查询某同学的学生详情",
              },
              {
                label: "最新名单下载",
                prompt: "给我最新批次名单下载入口",
              },
            ],
    };
  }

  const exactMatch = matchedRows.find((row) =>
    searchTokens.some((token) => row.grade.localeCompare(token, "zh-Hans-CN", { sensitivity: "base" }) === 0)
  );
  const resolvedGrade = exactMatch?.grade ?? matchedRows[0]?.grade ?? normalizedInput;

  const [totalInGrade, collegeRows] = await prisma.$transaction([
    prisma.student.count({
      where: {
        grade: resolvedGrade,
      },
    }),
    prisma.student.groupBy({
      by: ["collegeName"],
      where: {
        grade: resolvedGrade,
      },
      _count: {
        collegeName: true,
      },
      orderBy: {
        _count: {
          collegeName: "desc",
        },
      },
      take: 8,
    }),
  ]);

  const topColleges = collegeRows.map((row) => {
    const count =
      typeof row._count === "object" &&
      row._count &&
      "collegeName" in row._count &&
      typeof row._count.collegeName === "number"
        ? row._count.collegeName
        : 0;
    return {
      collegeName: row.collegeName,
      count,
      ratioInGrade: totalInGrade > 0 ? Number(((count / totalInGrade) * 100).toFixed(2)) : 0,
    };
  });

  return {
    cardType: "students-grade-query-card",
    status: "found",
    query: normalizedInput,
    resolvedGrade,
    totalStudents,
    totalInGrade,
    ratio: totalStudents > 0 ? Number(((totalInGrade / totalStudents) * 100).toFixed(2)) : 0,
    topColleges,
    quickPrompts: [
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
      },
      {
        label: "未纳入原因",
        prompt: "为什么某同学未被纳入资助关注",
      },
      {
        label: "最新名单下载",
        prompt: "给我最新批次名单下载入口",
      },
    ].slice(0, 3),
  };
}

function normalizeCounselorKey(input: { counselorNo: string; counselorName: string }) {
  const counselorNo = input.counselorNo.trim();
  const counselorName = input.counselorName.trim();
  return counselorNo || counselorName;
}

function normalizeClassKey(input: { grade: string; className: string }) {
  return `${input.grade.trim()}::${input.className.trim()}`;
}

function isActiveCounselorRelation(flag: string | null | undefined) {
  const normalized = (flag ?? "").trim().toLowerCase();
  if (!normalized) {
    return true;
  }
  return normalized === "true" || normalized === "1" || normalized === "y" || normalized === "yes";
}

async function getCounselorAnalyticsSnapshot() {
  const [relations, studentGroupedRows] = await Promise.all([
    prisma.counselorClass.findMany({
      select: {
        counselorNo: true,
        counselorName: true,
        grade: true,
        className: true,
        isActive: true,
      },
    }),
    prisma.student.groupBy({
      by: ["grade", "className", "collegeName"],
      _count: {
        _all: true,
      },
    }),
  ]);

  // 统计口径：仅纳入有效状态关系；无效状态不进入任何汇总/排行。
  const activeRelations = relations.filter((relation) => isActiveCounselorRelation(relation.isActive));

  const classStudentStats = new Map<
    string,
    {
      totalStudents: number;
      dominantCollege: string | null;
      dominantCount: number;
    }
  >();

  for (const row of studentGroupedRows) {
    const classKey = normalizeClassKey({
      grade: row.grade,
      className: row.className,
    });
    const count = typeof row._count._all === "number" ? row._count._all : 0;
    const current = classStudentStats.get(classKey) ?? {
      totalStudents: 0,
      dominantCollege: null,
      dominantCount: 0,
    };
    current.totalStudents += count;
    if (count > current.dominantCount) {
      current.dominantCount = count;
      current.dominantCollege = row.collegeName.trim() || null;
    }
    classStudentStats.set(classKey, current);
  }

  const uniqueClassKeys = new Set<string>();
  const counselorMap = new Map<
    string,
    {
      counselorNo: string;
      counselorName: string;
      classKeys: Set<string>;
      activeClassKeys: Set<string>;
      collegeNames: Set<string>;
      studentCount: number;
    }
  >();

  for (const relation of activeRelations) {
    const counselorKey = normalizeCounselorKey(relation);
    if (!counselorKey) {
      continue;
    }

    const classKey = normalizeClassKey(relation);
    if (!classKey || classKey === "::") {
      continue;
    }

    uniqueClassKeys.add(classKey);

    const counselor =
      counselorMap.get(counselorKey) ??
      (() => {
        const created = {
          counselorNo: relation.counselorNo.trim(),
          counselorName: relation.counselorName.trim() || relation.counselorNo.trim() || "未命名辅导员",
          classKeys: new Set<string>(),
          activeClassKeys: new Set<string>(),
          collegeNames: new Set<string>(),
          studentCount: 0,
        };
        counselorMap.set(counselorKey, created);
        return created;
      })();

    if (!counselor.classKeys.has(classKey)) {
      counselor.classKeys.add(classKey);
      const classStats = classStudentStats.get(classKey);
      if (classStats) {
        counselor.studentCount += classStats.totalStudents;
        if (classStats.dominantCollege) {
          counselor.collegeNames.add(classStats.dominantCollege);
        }
      }
    }

    counselor.activeClassKeys.add(classKey);
  }

  const counselors = Array.from(counselorMap.values());
  const totalCounselors = counselors.length;
  const totalClasses = uniqueClassKeys.size;
  const totalRelations = activeRelations.length;
  const activeCounselors = totalCounselors;

  return {
    counselors,
    totalCounselors,
    totalClasses,
    totalRelations,
    activeCounselors,
  };
}

export async function buildCounselorOverviewCard(): Promise<CounselorOverviewCardData> {
  const snapshot = await getCounselorAnalyticsSnapshot();

  return {
    cardType: "counselor-overview-card",
    summary: {
      totalCounselors: snapshot.totalCounselors,
      totalClasses: snapshot.totalClasses,
      totalRelations: snapshot.totalRelations,
      activeCounselors: snapshot.activeCounselors,
    },
    quickPrompts: [
      {
        label: "最新名单下载",
        prompt: "给我最新批次名单下载入口",
      },
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
      },
      {
        label: "未纳入原因",
        prompt: "为什么某同学未被纳入资助关注",
      },
    ],
  };
}

export async function buildCounselorClassLoadTopCard(
  topN = 10
): Promise<CounselorClassLoadTopCardData> {
  const safeTopN = Number.isFinite(topN) ? Math.max(3, Math.min(20, Math.round(topN))) : 10;
  const snapshot = await getCounselorAnalyticsSnapshot();
  const eligibleCounselors = snapshot.counselors;

  const items = eligibleCounselors
    .map((item) => ({
      counselorNo: item.counselorNo || "-",
      counselorName: item.counselorName || item.counselorNo || "未命名辅导员",
      classCount: item.classKeys.size,
      activeClassCount: item.activeClassKeys.size,
      studentCount: item.studentCount,
    }))
    .sort((left, right) => {
      if (right.studentCount !== left.studentCount) {
        return right.studentCount - left.studentCount;
      }
      if (right.activeClassCount !== left.activeClassCount) {
        return right.activeClassCount - left.activeClassCount;
      }
      if (right.classCount !== left.classCount) {
        return right.classCount - left.classCount;
      }
      return left.counselorNo.localeCompare(right.counselorNo, "zh-Hans-CN", { sensitivity: "base" });
    })
    .slice(0, safeTopN)
    .map((item, index) => ({
      rank: index + 1,
      ...item,
    }));

  return {
    cardType: "counselor-class-load-top-card",
    totalCounselors: eligibleCounselors.length,
    items,
    quickPrompts: [
      {
        label: "最新名单下载",
        prompt: "给我最新批次名单下载入口",
      },
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
      },
      {
        label: "未纳入原因",
        prompt: "为什么某同学未被纳入资助关注",
      },
    ],
  };
}

export async function buildCounselorStudentLoadTopCard(
  topN = 10
): Promise<CounselorStudentLoadTopCardData> {
  const safeTopN = Number.isFinite(topN) ? Math.max(3, Math.min(20, Math.round(topN))) : 10;
  const snapshot = await getCounselorAnalyticsSnapshot();
  const eligibleCounselors = snapshot.counselors;

  const items = eligibleCounselors
    .map((item) => ({
      counselorNo: item.counselorNo || "-",
      counselorName: item.counselorName || item.counselorNo || "未命名辅导员",
      studentCount: item.studentCount,
      classCount: item.classKeys.size,
      activeClassCount: item.activeClassKeys.size,
    }))
    .sort((left, right) => {
      if (right.studentCount !== left.studentCount) {
        return right.studentCount - left.studentCount;
      }
      if (right.classCount !== left.classCount) {
        return right.classCount - left.classCount;
      }
      return left.counselorNo.localeCompare(right.counselorNo, "zh-Hans-CN", { sensitivity: "base" });
    })
    .slice(0, safeTopN)
    .map((item, index) => ({
      rank: index + 1,
      ...item,
    }));

  return {
    cardType: "counselor-student-load-top-card",
    totalCounselors: eligibleCounselors.length,
    items,
    quickPrompts: [
      {
        label: "最新名单下载",
        prompt: "给我最新批次名单下载入口",
      },
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
      },
      {
        label: "未纳入原因",
        prompt: "为什么某同学未被纳入资助关注",
      },
    ],
  };
}

export async function buildCounselorCollegeDistributionCard(
  topN = 12
): Promise<CounselorCollegeDistributionCardData> {
  const safeTopN = Number.isFinite(topN) ? Math.max(3, Math.min(20, Math.round(topN))) : 12;
  const snapshot = await getCounselorAnalyticsSnapshot();

  const counselorSetByCollege = new Map<string, Set<string>>();
  const mappedCounselors = new Set<string>();

  for (const counselor of snapshot.counselors) {
    const counselorKey = counselor.counselorNo || counselor.counselorName;
    if (!counselorKey) {
      continue;
    }
    if (counselor.collegeNames.size === 0) {
      continue;
    }
    mappedCounselors.add(counselorKey);
    for (const collegeName of counselor.collegeNames) {
      const normalizedCollegeName = collegeName.trim();
      if (!normalizedCollegeName) {
        continue;
      }
      const current = counselorSetByCollege.get(normalizedCollegeName) ?? new Set<string>();
      current.add(counselorKey);
      counselorSetByCollege.set(normalizedCollegeName, current);
    }
  }

  const items = Array.from(counselorSetByCollege.entries())
    .map(([collegeName, counselors]) => ({
      collegeName,
      counselorCount: counselors.size,
      ratio:
        snapshot.totalCounselors > 0
          ? Number(((counselors.size / snapshot.totalCounselors) * 100).toFixed(2))
          : 0,
    }))
    .sort((left, right) => {
      if (right.counselorCount !== left.counselorCount) {
        return right.counselorCount - left.counselorCount;
      }
      return left.collegeName.localeCompare(right.collegeName, "zh-Hans-CN", {
        sensitivity: "base",
      });
    })
    .slice(0, safeTopN);

  return {
    cardType: "counselor-college-distribution-card",
    totalCounselors: snapshot.totalCounselors,
    mappedCounselors: mappedCounselors.size,
    unmappedCounselors: Math.max(0, snapshot.totalCounselors - mappedCounselors.size),
    items,
    quickPrompts: [
      {
        label: "最新名单下载",
        prompt: "给我最新批次名单下载入口",
      },
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
      },
      {
        label: "未纳入原因",
        prompt: "为什么某同学未被纳入资助关注",
      },
    ],
  };
}

function buildMonthlyRange(year: number, month: number) {
  const normalizedYear = Math.max(2000, Math.min(2100, year));
  const normalizedMonth = Math.max(1, Math.min(12, month));
  const daysInMonth = new Date(Date.UTC(normalizedYear, normalizedMonth, 0)).getUTCDate();
  return {
    startDate: `${normalizedYear}-${pad2(normalizedMonth)}-01`,
    endDate: `${normalizedYear}-${pad2(normalizedMonth)}-${pad2(daysInMonth)}`,
    label: `${normalizedYear}年${normalizedMonth}月`,
  };
}

function buildYearlyRange(year: number) {
  const normalizedYear = Math.max(2000, Math.min(2100, year));
  return {
    startDate: `${normalizedYear}-01-01`,
    endDate: `${normalizedYear}-12-31`,
    label: `${normalizedYear}年`,
  };
}

function buildLast30DaysRange(now = new Date()) {
  const endDate = toDateOnlyInShanghai(now);
  const end = parseDateOnly(endDate);
  const start = new Date(end.getTime() - 29 * 24 * 60 * 60 * 1000);
  const startDate = start.toISOString().slice(0, 10);
  return {
    startDate,
    endDate,
    label: "过去30天",
  };
}

async function queryStudentTransactionsInRange(input: {
  studentNo: string;
  startDate: string;
  endDate: string;
}) {
  const transactions = await prisma.cardTransaction.findMany({
    where: {
      studentNo: input.studentNo,
      txnTime: {
        gte: toDateWithShanghaiOffset(input.startDate),
        lte: toDateWithShanghaiOffset(input.endDate, true),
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

  const dailyMap = new Map<
    string,
    {
      totalAmount: number;
      txnCount: number;
    }
  >();

  for (const transaction of transactions) {
    const day = shanghaiDayKey(transaction.txnTime);
    const amount = toDecimalNumber(transaction.amount);
    const current = dailyMap.get(day) ?? { totalAmount: 0, txnCount: 0 };
    current.totalAmount += amount;
    current.txnCount += 1;
    dailyMap.set(day, current);
  }

  const cursor = new Date(`${input.startDate}T00:00:00.000Z`);
  const end = new Date(`${input.endDate}T00:00:00.000Z`);
  const daily: Array<{
    date: string;
    totalAmount: number;
    txnCount: number;
  }> = [];

  while (cursor <= end) {
    const date = cursor.toISOString().slice(0, 10);
    const aggregate = dailyMap.get(date);
    daily.push({
      date,
      totalAmount: Number((aggregate?.totalAmount ?? 0).toFixed(2)),
      txnCount: aggregate?.txnCount ?? 0,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  const totalAmount = Number(daily.reduce((sum, row) => sum + row.totalAmount, 0).toFixed(2));
  const totalTxnCount = daily.reduce((sum, row) => sum + row.txnCount, 0);
  const noConsumptionDays = daily.filter((row) => row.totalAmount <= 0).length;
  const peakAmount = Number(daily.reduce((max, row) => Math.max(max, row.totalAmount), 0).toFixed(2));
  const avgDailyAmount = daily.length > 0 ? Number((totalAmount / daily.length).toFixed(2)) : 0;

  return {
    daily,
    summary: {
      totalAmount,
      totalTxnCount,
      noConsumptionDays,
      peakAmount,
      avgDailyAmount,
    },
  };
}

async function findStudentByNo(studentNo: string, collegeCodes?: string[] | null) {
  const scopedCollegeCodeFilter = buildScopedCollegeCodeFilter(collegeCodes);
  return prisma.student.findFirst({
    where: {
      studentNo,
      collegeCode: scopedCollegeCodeFilter,
    },
    select: {
      studentNo: true,
      name: true,
      collegeName: true,
      majorName: true,
      grade: true,
      className: true,
    },
  });
}

async function findStudentsByName(name: string, collegeCodes?: string[] | null) {
  const scopedCollegeCodeFilter = buildScopedCollegeCodeFilter(collegeCodes);

  if (scopedCollegeCodeFilter) {
    const exactScoped = await prisma.student.findMany({
      where: {
        name: {
          equals: name,
        },
        collegeCode: scopedCollegeCodeFilter,
      },
      select: {
        studentNo: true,
        name: true,
        collegeName: true,
        majorName: true,
        grade: true,
        className: true,
      },
      orderBy: [{ grade: "desc" }, { studentNo: "asc" }],
      take: 12,
    });

    if (exactScoped.length > 0) {
      return exactScoped;
    }

    return prisma.student.findMany({
      where: {
        name: {
          contains: name,
        },
        collegeCode: scopedCollegeCodeFilter,
      },
      select: {
        studentNo: true,
        name: true,
        collegeName: true,
        majorName: true,
        grade: true,
        className: true,
      },
      orderBy: [{ grade: "desc" }, { studentNo: "asc" }],
      take: 12,
    });
  }

  const exact = await prisma.student.findMany({
    where: {
      name: {
        equals: name,
      },
    },
    select: {
      studentNo: true,
      name: true,
      collegeName: true,
      majorName: true,
      grade: true,
      className: true,
    },
    orderBy: [{ grade: "desc" }, { studentNo: "asc" }],
    take: 12,
  });

  if (exact.length > 0) {
    return exact;
  }

  return prisma.student.findMany({
    where: {
      name: {
        contains: name,
      },
    },
    select: {
      studentNo: true,
      name: true,
      collegeName: true,
      majorName: true,
      grade: true,
      className: true,
    },
    orderBy: [{ grade: "desc" }, { studentNo: "asc" }],
    take: 12,
  });
}

async function buildStudentProfileCard(input: {
  query: string;
  student: {
    studentNo: string;
    name: string;
    collegeName: string;
    majorName: string;
    grade: string;
    className: string;
  };
  hideCounselor?: boolean;
}): Promise<StudentLookupCardData> {
  const rawDataRange = await getRawTransactionDateRange();
  const referenceDateString = rawDataRange.endDate ?? toDateOnlyInShanghai(new Date());
  const referenceDate = parseDateOnly(referenceDateString);
  const referenceYear = referenceDate.getUTCFullYear();
  const referenceMonth = referenceDate.getUTCMonth() + 1;
  const monthRange = buildMonthlyRange(referenceYear, referenceMonth);
  const yearRange = buildYearlyRange(referenceYear);
  const last30Range = (() => {
    const end = parseDateOnly(referenceDateString);
    const start = new Date(end.getTime() - 29 * 24 * 60 * 60 * 1000);
    return {
      startDate: start.toISOString().slice(0, 10),
      endDate: referenceDateString,
    };
  })();

  const [counselors, aggregateAll, last30Data, monthData, yearData] = await Promise.all([
    input.hideCounselor
      ? Promise.resolve([])
      : prisma.counselorClass.findMany({
          where: {
            grade: input.student.grade,
            className: input.student.className,
          },
          select: {
            counselorName: true,
          },
          distinct: ["counselorName"],
          orderBy: {
            counselorName: "asc",
          },
        }),
    prisma.cardTransaction.aggregate({
      where: {
        studentNo: input.student.studentNo,
        txnStatus: TxnStatus.SUCCESS,
        amount: {
          gt: new Prisma.Decimal(0),
        },
        txnType: {
          in: [...VALID_TXN_TYPES],
        },
      },
      _count: {
        _all: true,
      },
      _sum: {
        amount: true,
      },
      _min: {
        txnTime: true,
      },
      _max: {
        txnTime: true,
      },
    }),
    (async () => {
      const summary = await prisma.cardTransaction.aggregate({
        where: {
          studentNo: input.student.studentNo,
          txnTime: {
            gte: toDateWithShanghaiOffset(last30Range.startDate),
            lte: toDateWithShanghaiOffset(last30Range.endDate, true),
          },
          txnStatus: TxnStatus.SUCCESS,
          amount: {
            gt: new Prisma.Decimal(0),
          },
          txnType: {
            in: [...VALID_TXN_TYPES],
          },
        },
        _count: {
          _all: true,
        },
        _sum: {
          amount: true,
        },
      });
      return {
        amount: Number(toDecimalNumber(summary._sum.amount ?? 0).toFixed(2)),
        count: summary._count._all,
      };
    })(),
    (async () => {
      const summary = await prisma.cardTransaction.aggregate({
        where: {
          studentNo: input.student.studentNo,
          txnTime: {
            gte: toDateWithShanghaiOffset(monthRange.startDate),
            lte: toDateWithShanghaiOffset(monthRange.endDate, true),
          },
          txnStatus: TxnStatus.SUCCESS,
          amount: {
            gt: new Prisma.Decimal(0),
          },
          txnType: {
            in: [...VALID_TXN_TYPES],
          },
        },
        _count: {
          _all: true,
        },
        _sum: {
          amount: true,
        },
      });
      return {
        amount: Number(toDecimalNumber(summary._sum.amount ?? 0).toFixed(2)),
        count: summary._count._all,
      };
    })(),
    (async () => {
      const summary = await prisma.cardTransaction.aggregate({
        where: {
          studentNo: input.student.studentNo,
          txnTime: {
            gte: toDateWithShanghaiOffset(yearRange.startDate),
            lte: toDateWithShanghaiOffset(yearRange.endDate, true),
          },
          txnStatus: TxnStatus.SUCCESS,
          amount: {
            gt: new Prisma.Decimal(0),
          },
          txnType: {
            in: [...VALID_TXN_TYPES],
          },
        },
        _count: {
          _all: true,
        },
        _sum: {
          amount: true,
        },
      });
      return {
        amount: Number(toDecimalNumber(summary._sum.amount ?? 0).toFixed(2)),
        count: summary._count._all,
      };
    })(),
  ]);

  const counselorNames = counselors
    .map((item) => item.counselorName?.trim())
    .filter((name): name is string => Boolean(name));

  return {
    cardType: "student-lookup-card",
    status: "found",
    query: input.query,
    student: input.student,
    counselors: counselorNames,
    consumption: {
      totalAmount: Number(toDecimalNumber(aggregateAll._sum.amount ?? 0).toFixed(2)),
      totalTxnCount: aggregateAll._count._all,
      firstTxnDate: aggregateAll._min.txnTime ? shanghaiDayKey(aggregateAll._min.txnTime) : null,
      lastTxnDate: aggregateAll._max.txnTime ? shanghaiDayKey(aggregateAll._max.txnTime) : null,
      dataRangeStart: rawDataRange.startDate,
      dataRangeEnd: rawDataRange.endDate,
      monthLabel: monthRange.label,
      yearLabel: yearRange.label,
      last30DaysAmount: last30Data.amount,
      last30DaysTxnCount: last30Data.count,
      currentMonthAmount: monthData.amount,
      currentMonthTxnCount: monthData.count,
      currentYearAmount: yearData.amount,
      currentYearTxnCount: yearData.count,
    },
    quickPrompts: [
      {
        label: "过去30天消费",
        prompt: `查看学号 ${input.student.studentNo} 过去30天消费情况`,
      },
      {
        label: `${monthRange.label}消费`,
        prompt: `查看学号 ${input.student.studentNo} ${monthRange.label}消费情况`,
      },
      {
        label: `${yearRange.label}消费`,
        prompt: `查看学号 ${input.student.studentNo} ${yearRange.label}消费情况`,
      },
    ],
  };
}

export async function buildStudentLookupCard(input: {
  studentNo?: string | null;
  studentName?: string | null;
  scenario?: "profile" | "trend" | "consumption";
  rangeType?: "last30d" | "month" | "year";
  year?: number | null;
  month?: number | null;
  collegeCodes?: string[] | null;
  hideCounselor?: boolean;
}): Promise<StudentLookupCardData> {
  const normalizedStudentNo = input.studentNo?.trim() || "";
  const normalizedStudentName = input.studentName?.trim() || "";

  const resolveConsumptionPrompt = (studentNo: string) => {
    if (input.rangeType === "month") {
      if (input.year && input.month) {
        return `查看学号 ${studentNo} ${input.year}年${input.month}月消费情况`;
      }
      return `查看学号 ${studentNo} 本月消费情况`;
    }
    if (input.rangeType === "year") {
      if (input.year) {
        return `查看学号 ${studentNo} ${input.year}年消费情况`;
      }
      return `查看学号 ${studentNo} 今年消费情况`;
    }
    return `查看学号 ${studentNo} 过去30天消费情况`;
  };

  const resolveFollowUpPrompt = (studentNo: string) => {
    if (input.scenario === "trend") {
      return `查看学号 ${studentNo} 的消费趋势`;
    }
    if (input.scenario === "consumption") {
      return resolveConsumptionPrompt(studentNo);
    }
    return `查看学号 ${studentNo} 的学生详情`;
  };

  const missingIdentitySuggestions =
    input.scenario === "trend"
      ? [
          "请直接输入学号，例如：查看学号 20250001 的消费趋势。",
          "也可按姓名查询，例如：查看张三的消费趋势。",
          "如需先确认身份，可输入：查询张三的学生详情。",
        ]
      : input.scenario === "consumption"
        ? [
            "请直接输入学号，例如：查看学号 20250001 过去30天消费情况。",
            "也可按姓名查询，例如：查看张三过去30天消费情况。",
            "如需先确认身份，可输入：查询张三的学生详情。",
          ]
        : [
            "请提供学号或姓名，例如：查看学号 20250001 的学生详情。",
            "如按姓名查询，可输入：查询某同学的学生详情。",
          ];

  if (normalizedStudentNo) {
    const student = await findStudentByNo(normalizedStudentNo, input.collegeCodes);
    if (!student) {
      return {
        cardType: "student-lookup-card",
        status: "not_found",
        query: normalizedStudentNo,
        queryType: "studentNo",
        suggestions: [
          "请确认学号是否正确（例如 20250001）。",
          "也可以改为按姓名查询，例如：查询某同学的学生详情。",
        ],
      };
    }
    return buildStudentProfileCard({
      query: normalizedStudentNo,
      student,
      hideCounselor: input.hideCounselor,
    });
  }

  if (!normalizedStudentName) {
    return {
      cardType: "student-lookup-card",
      status: "not_found",
      query: "",
      queryType: "name",
      suggestions: missingIdentitySuggestions,
    };
  }

  const matched = await findStudentsByName(normalizedStudentName, input.collegeCodes);
  if (matched.length === 0) {
    return {
      cardType: "student-lookup-card",
      status: "not_found",
      query: normalizedStudentName,
      queryType: "name",
      suggestions:
        input.scenario === "trend"
          ? [
              "未找到同名学生，请检查姓名后重试。",
              "如你有学号，可直接输入：查看学号 XXXXXXX 的消费趋势。",
            ]
          : input.scenario === "consumption"
            ? [
                "未找到同名学生，请检查姓名后重试。",
                "如你有学号，可直接输入：查看学号 XXXXXXX 过去30天消费情况。",
              ]
            : [
                "未找到同名学生，请检查姓名后重试。",
                "如你有学号，可直接输入：查看学号 XXXXXXX 的学生详情。",
              ],
    };
  }

  if (matched.length === 1) {
    return buildStudentProfileCard({
      query: normalizedStudentName,
      student: matched[0],
      hideCounselor: input.hideCounselor,
    });
  }

  return {
    cardType: "student-lookup-card",
    status: "ambiguous",
    query: normalizedStudentName,
    totalMatches: matched.length,
    candidates: matched.map((item) => ({
      studentNo: item.studentNo,
      name: item.name,
      collegeName: item.collegeName,
      grade: item.grade,
      className: item.className,
      confirmPrompt: resolveFollowUpPrompt(item.studentNo),
    })),
  };
}

export async function buildStudentNonCandidateExplainCard(input: {
  runId?: bigint | null;
  studentNo?: string | null;
  studentName?: string | null;
  collegeCodes?: string[] | null;
}): Promise<StudentNonCandidateExplainCardData | null> {
  const normalizedStudentNo = input.studentNo?.trim() || "";
  const normalizedStudentName = input.studentName?.trim() || "";

  const scopedCollegeCodeFilter = buildScopedCollegeCodeFilter(input.collegeCodes);

  const run = await resolveRunWithRule(input.runId);
  if (!run) {
    return null;
  }

  if (normalizedStudentNo) {
    const student = await findStudentByNo(normalizedStudentNo, input.collegeCodes);
    if (!student) {
      return {
        cardType: "student-non-candidate-explain-card",
        status: "not_found",
        query: normalizedStudentNo,
        queryType: "studentNo",
        suggestions: [
          "请确认学号后重试，例如：为什么学号 20250001 未被纳入资助关注。",
          "也可以按姓名提问，例如：某同学为什么未被纳入资助关注。",
        ],
      };
    }

    const runResult = await prisma.statTaskResult.findFirst({
      where: {
        runId: run.id,
        studentNo: student.studentNo,
        student: scopedCollegeCodeFilter
          ? {
              collegeCode: scopedCollegeCodeFilter,
            }
          : undefined,
      },
      select: {
        totalTxnCount: true,
        totalAmount: true,
        consumeDays: true,
        avgMonthlyTxnCount: true,
        avgDailyAmount: true,
        isCandidate: true,
        conditionChecks: true,
        selectionReason: true,
      },
    });

    if (!runResult) {
      return {
        cardType: "student-non-candidate-explain-card",
        status: "not_found",
        query: normalizedStudentNo,
        queryType: "studentNo",
        suggestions: [
          "该学生在最新批次中暂无统计结果，可先查看最新批次状态。",
          `查看学号 ${student.studentNo} 的学生详情`,
        ],
      };
    }

    const startDate = shanghaiDayKey(run.task.startDate);
    const endDate = shanghaiDayKey(run.task.endDate);
    const dayCount = daysDiffInclusive(startDate, endDate);
    const period = await queryStudentTransactionsInRange({
      studentNo: student.studentNo,
      startDate,
      endDate,
    });

    const metricSnapshot = buildMetricSnapshotFromResult(runResult);
    const conditions = normalizeConditionEvaluations({
      conditionChecks: runResult.conditionChecks,
      conditions: run.task.rule.conditions,
      metricSnapshot,
      windowDays: dayCount,
    });
    const logicGroup = run.task.rule.conditions[0]?.logicGroup?.toUpperCase() === "OR" ? "OR" : "AND";
    const explanation = buildNonCandidateNarrative({
      isCandidate: runResult.isCandidate,
      selectionReason: runResult.selectionReason,
      conditionEvaluations: conditions,
      logicGroup,
    });

    return {
      cardType: "student-non-candidate-explain-card",
      status: "ready",
      query: normalizedStudentNo,
      student,
      run: {
        runId: run.id.toString(),
        runNo: run.runNo,
        taskName: run.task.taskName,
        statStatus: run.status,
        startDate,
        endDate,
        dayCount,
      },
      isCandidate: runResult.isCandidate,
      explanation,
      conditions,
      metrics: {
        totalTxnCount: runResult.totalTxnCount,
        totalAmount: toRoundedNumber(runResult.totalAmount),
        consumeDays: runResult.consumeDays,
        avgMonthlyTxnCount: toRoundedNumber(runResult.avgMonthlyTxnCount),
        avgDailyAmount: toRoundedNumber(runResult.avgDailyAmount),
      },
      periodStats: period.summary,
      daily: period.daily,
      quickPrompts: [
        {
          label: "查看学生详情",
          prompt: `查看学号 ${student.studentNo} 的学生详情`,
        },
        {
          label: "查看任务周期消费",
          prompt: `查看学号 ${student.studentNo} 的消费趋势`,
        },
        {
          label: "查看最新批次状态",
          prompt: "查看最新批次状态",
        },
      ],
    };
  }

  if (!normalizedStudentName) {
    return {
      cardType: "student-non-candidate-explain-card",
      status: "not_found",
      query: "",
      queryType: "name",
      suggestions: [
        "请提供姓名或学号，例如：某同学为什么未被纳入资助关注。",
        "如果知道学号，可直接输入：为什么学号 20250001 未被纳入资助关注。",
      ],
    };
  }

  const matched = await findStudentsByName(normalizedStudentName, input.collegeCodes);
  if (matched.length === 0) {
    return {
      cardType: "student-non-candidate-explain-card",
      status: "not_found",
      query: normalizedStudentName,
      queryType: "name",
      suggestions: [
        "未找到该姓名，请检查后重试。",
        "可改用学号提问：为什么学号 XXXXXXX 未被纳入资助关注。",
      ],
    };
  }

  if (matched.length > 1) {
    return {
      cardType: "student-non-candidate-explain-card",
      status: "ambiguous",
      query: normalizedStudentName,
      totalMatches: matched.length,
      candidates: matched.map((item) => ({
        studentNo: item.studentNo,
        name: item.name,
        collegeName: item.collegeName,
        grade: item.grade,
        className: item.className,
        confirmPrompt: `为什么学号 ${item.studentNo} 未被纳入资助关注`,
      })),
    };
  }

  return buildStudentNonCandidateExplainCard({
    runId: input.runId,
    studentNo: matched[0]?.studentNo ?? null,
    collegeCodes: input.collegeCodes,
  });
}

export async function buildStudentCandidateDiagnosis(input: {
  runId?: bigint | null;
  studentNo?: string | null;
  studentName?: string | null;
  collegeCodes?: string[] | null;
}): Promise<StudentCandidateDiagnosisData | null> {
  const output = await buildStudentNonCandidateExplainCard(input);
  if (!output) {
    return null;
  }

  if (output.status === "not_found") {
    return {
      status: "not_found",
      query: output.query,
      queryType: output.queryType,
      suggestions: output.suggestions,
    };
  }

  if (output.status === "ambiguous") {
    return {
      status: "ambiguous",
      query: output.query,
      totalMatches: output.totalMatches,
      candidates: output.candidates,
    };
  }

  return {
    status: "ready",
    query: output.query,
    student: output.student,
    run: output.run,
    isCandidate: output.isCandidate,
    conclusion: output.isCandidate ? "是" : "否",
    explanation: output.explanation,
    conditions: output.conditions,
    metrics: output.metrics,
    periodStats: output.periodStats,
  };
}

function normalizeCandidateCollegeQueryInput(value?: string | null) {
  const normalized = value?.trim() ?? "";
  return normalized.length > 0 ? normalized : "";
}

function normalizeChatPage(page?: number | null) {
  if (!Number.isFinite(page)) {
    return 1;
  }
  return Math.min(999, Math.max(1, Math.floor(page ?? 1)));
}

function normalizeChatPageSize(pageSize?: number | null) {
  if (!Number.isFinite(pageSize)) {
    return 20;
  }
  return Math.min(50, Math.max(1, Math.floor(pageSize ?? 20)));
}

function toCollegeCandidatePrompt(collegeName: string, page = 1) {
  const normalizedCollege = collegeName.trim();
  if (page <= 1) {
    return `查看${normalizedCollege}有哪些隐形贫困生`;
  }
  return `查看${normalizedCollege}有哪些隐形贫困生 第${page}页`;
}

export async function buildCollegeCandidateList(input: {
  runId?: bigint | null;
  collegeName?: string | null;
  collegeCodes?: string[] | null;
  page?: number | null;
  pageSize?: number | null;
}): Promise<CollegeCandidateListData | null> {
  const run = await resolveRunWithRule(input.runId);
  if (!run) {
    return null;
  }

  const normalizedCollegeName = normalizeCandidateCollegeQueryInput(input.collegeName);
  const page = normalizeChatPage(input.page);
  const pageSize = normalizeChatPageSize(input.pageSize);
  const scopedCollegeCodeFilter = buildScopedCollegeCodeFilter(input.collegeCodes);

  const resolveSuggestionColleges = async () => {
    const colleges = await prisma.student.findMany({
      where: {
        collegeCode: scopedCollegeCodeFilter,
        statTaskResults: {
          some: {
            runId: run.id,
            isCandidate: true,
          },
        },
      },
      select: {
        collegeName: true,
      },
      distinct: ["collegeName"],
      orderBy: [
        {
          collegeName: "asc",
        },
      ],
      take: 8,
    });

    return colleges
      .map((item) => item.collegeName.trim())
      .filter(Boolean)
      .map((collegeName) => ({
        collegeName,
        prompt: toCollegeCandidatePrompt(collegeName),
      }));
  };

  if (!normalizedCollegeName) {
    return {
      status: "not_found",
      query: "",
      run: {
        runId: run.id.toString(),
        runNo: run.runNo,
        taskName: run.task.taskName,
      },
      suggestions: await resolveSuggestionColleges(),
    };
  }

  const exactWhere: Prisma.StatTaskResultWhereInput = {
    runId: run.id,
    isCandidate: true,
    student: {
      collegeCode: scopedCollegeCodeFilter,
      collegeName: {
        equals: normalizedCollegeName,
      },
    },
  };
  const fuzzyWhere: Prisma.StatTaskResultWhereInput = {
    runId: run.id,
    isCandidate: true,
    student: {
      collegeCode: scopedCollegeCodeFilter,
      collegeName: {
        contains: normalizedCollegeName,
      },
    },
  };

  const exactCount = await prisma.statTaskResult.count({
    where: exactWhere,
  });
  const selectedWhere = exactCount > 0 ? exactWhere : fuzzyWhere;
  const total = await prisma.statTaskResult.count({
    where: selectedWhere,
  });

  if (total <= 0) {
    return {
      status: "not_found",
      query: normalizedCollegeName,
      run: {
        runId: run.id.toString(),
        runNo: run.runNo,
        taskName: run.task.taskName,
      },
      suggestions: await resolveSuggestionColleges(),
    };
  }

  const skip = (page - 1) * pageSize;
  const items = await prisma.statTaskResult.findMany({
    where: selectedWhere,
    select: {
      studentNo: true,
      totalTxnCount: true,
      totalAmount: true,
      avgDailyAmount: true,
      avgMonthlyTxnCount: true,
      student: {
        select: {
          studentNo: true,
          name: true,
          collegeName: true,
          grade: true,
          className: true,
        },
      },
    },
    orderBy: [{ avgDailyAmount: "asc" }, { studentNo: "asc" }],
    skip,
    take: pageSize,
  });

  const resolvedCollege =
    items.find((item) => item.student.collegeName.trim().length > 0)?.student.collegeName.trim() ??
    normalizedCollegeName;
  const totalStudents = await prisma.student.count({
    where: {
      collegeCode: scopedCollegeCodeFilter,
      collegeName:
        exactCount > 0
          ? {
              equals: normalizedCollegeName,
            }
          : {
              contains: normalizedCollegeName,
            },
    },
  });

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const nextPagePrompt = page < totalPages ? toCollegeCandidatePrompt(resolvedCollege, page + 1) : null;

  return {
    status: "ready",
    query: normalizedCollegeName,
    resolvedCollege,
    run: {
      runId: run.id.toString(),
      runNo: run.runNo,
      taskName: run.task.taskName,
    },
    page,
    pageSize,
    total,
    totalPages,
    summary: {
      candidateCount: total,
      totalStudents,
      candidateRatio: totalStudents > 0 ? Number(((total / totalStudents) * 100).toFixed(2)) : 0,
    },
    items: items.map((item) => ({
      studentNo: item.student.studentNo,
      name: item.student.name,
      grade: item.student.grade,
      className: item.student.className,
      avgDailyAmount: toRoundedNumber(item.avgDailyAmount),
      avgMonthlyTxnCount: toRoundedNumber(item.avgMonthlyTxnCount),
      totalTxnCount: item.totalTxnCount,
      totalAmount: toRoundedNumber(item.totalAmount),
    })),
    nextPagePrompt,
  };
}

export async function buildViewerProfileCard(input: {
  userId: string;
  name: string;
  loginType: "LOCAL" | "SSO" | "MIXED";
  stableId: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  identityType: string | null;
  identityName: string | null;
  email: string;
  roleCodes: string[];
  roleNames: string[];
  pathname?: string | null;
  runId?: string | null;
  studentNo?: string | null;
}): Promise<ViewerProfileCardData> {
  return {
    cardType: "viewer-profile-card",
    viewer: {
      userId: input.userId,
      name: input.name?.trim() || "未设置姓名",
      loginType: input.loginType,
      stableId: input.stableId?.trim() || null,
      departmentCode: input.departmentCode?.trim() || null,
      departmentName: input.departmentName?.trim() || null,
      identityType: input.identityType?.trim() || null,
      identityName: input.identityName?.trim() || null,
      email: input.email?.trim() || "-",
      roleCodes: input.roleCodes,
      roleNames: input.roleNames,
    },
    context: {
      pathname: input.pathname?.trim() || null,
      pageLabel: resolvePageLabel(input.pathname),
    },
    quickPrompts: buildPageQuickPrompts({
      pathname: input.pathname,
      runId: input.runId,
      studentNo: input.studentNo,
    }).slice(0, 3),
  };
}

export async function buildStudentConsumptionRangeCard(input: {
  studentNo: string;
  rangeType: "last30d" | "month" | "year";
  year?: number | null;
  month?: number | null;
  collegeCodes?: string[] | null;
}): Promise<StudentConsumptionRangeCardData | null> {
  const normalizedStudentNo = input.studentNo.trim();
  if (!normalizedStudentNo) {
    return null;
  }

  const student = await findStudentByNo(normalizedStudentNo, input.collegeCodes);
  if (!student) {
    return null;
  }

  const rawDataRange = await getRawTransactionDateRange();
  const referenceDateString = rawDataRange.endDate ?? toDateOnlyInShanghai(new Date());
  const referenceDate = parseDateOnly(referenceDateString);
  const referenceYear = referenceDate.getUTCFullYear();
  const referenceMonth = referenceDate.getUTCMonth() + 1;

  const requestedRange =
    input.rangeType === "month"
      ? buildMonthlyRange(input.year ?? referenceYear, input.month ?? referenceMonth)
      : input.rangeType === "year"
        ? buildYearlyRange(input.year ?? referenceYear)
        : buildLast30DaysRange(referenceDate);

  let effectiveStartDate = requestedRange.startDate;
  let effectiveEndDate = requestedRange.endDate;
  const noteParts: string[] = [];

  if (rawDataRange.startDate && compareDateOnly(effectiveStartDate, rawDataRange.startDate) < 0) {
    effectiveStartDate = rawDataRange.startDate;
    noteParts.push(`开始日期已按原始数据起始日 ${rawDataRange.startDate} 自动调整`);
  }
  if (rawDataRange.endDate && compareDateOnly(effectiveEndDate, rawDataRange.endDate) > 0) {
    effectiveEndDate = rawDataRange.endDate;
    noteParts.push(`结束日期已按原始数据截止日 ${rawDataRange.endDate} 自动调整`);
  }

  if (compareDateOnly(effectiveStartDate, effectiveEndDate) > 0) {
    if (rawDataRange.startDate && rawDataRange.endDate) {
      effectiveStartDate = rawDataRange.startDate;
      effectiveEndDate = rawDataRange.endDate;
      noteParts.push("请求区间超出数据范围，已切换为原始数据可用区间");
    } else {
      effectiveStartDate = requestedRange.startDate;
      effectiveEndDate = requestedRange.endDate;
    }
  }

  const queried = await queryStudentTransactionsInRange({
    studentNo: normalizedStudentNo,
    startDate: effectiveStartDate,
    endDate: effectiveEndDate,
  });

  const effectiveDays = daysDiffInclusive(effectiveStartDate, effectiveEndDate);
  const rangeLabel =
    input.rangeType === "last30d" && effectiveDays < 30
      ? `过去${effectiveDays}天`
      : requestedRange.label;

  const latestMonthRange = buildMonthlyRange(referenceYear, referenceMonth);
  const latestYearRange = buildYearlyRange(referenceYear);

  return {
    cardType: "student-consumption-range-card",
    studentNo: normalizedStudentNo,
    studentName: student.name,
    rangeType: input.rangeType,
    rangeLabel,
    range: {
      startDate: effectiveStartDate,
      endDate: effectiveEndDate,
    },
    dataRange: {
      startDate: rawDataRange.startDate,
      endDate: rawDataRange.endDate,
    },
    note: noteParts.length > 0 ? noteParts.join("；") : null,
    summary: queried.summary,
    daily: queried.daily,
    switchPrompts: [
      {
        label: "过去30天",
        prompt: `查看学号 ${normalizedStudentNo} 过去30天消费情况`,
      },
      {
        label: latestMonthRange.label,
        prompt: `查看学号 ${normalizedStudentNo} ${latestMonthRange.label}消费情况`,
      },
      {
        label: latestYearRange.label,
        prompt: `查看学号 ${normalizedStudentNo} ${latestYearRange.label}消费情况`,
      },
    ],
  };
}
