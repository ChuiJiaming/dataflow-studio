import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

function toNumber(value: Prisma.Decimal | number | string) {
  if (value instanceof Prisma.Decimal) {
    return Number(value.toString());
  }
  return Number(value);
}

export type CollegeRunReportSnapshot = {
  totalStudents: number;
  candidateCount: number;
  candidateRatio: number;
  avgCandidateDailyAmount: number;
  avgCandidateMonthlyTxnCount: number;
  collegeItems: Array<{
    collegeName: string;
    totalStudents: number;
    candidateCount: number;
    candidateRatio: number;
  }>;
  gradeItems: Array<{
    grade: string;
    totalStudents: number;
    candidateCount: number;
    candidateRatio: number;
  }>;
};

export async function buildCollegeRunReportSnapshot(input: {
  runId: bigint;
  collegeCodes: string[];
}): Promise<CollegeRunReportSnapshot> {
  const rows = await prisma.statTaskResult.findMany({
    where: {
      runId: input.runId,
      student: {
        collegeCode: {
          in: input.collegeCodes,
        },
      },
    },
    select: {
      isCandidate: true,
      avgDailyAmount: true,
      avgMonthlyTxnCount: true,
      student: {
        select: {
          collegeName: true,
          grade: true,
        },
      },
    },
  });

  const totalStudents = rows.length;
  const candidates = rows.filter((item) => item.isCandidate);
  const candidateCount = candidates.length;
  const candidateRatio =
    totalStudents > 0 ? Number(((candidateCount / totalStudents) * 100).toFixed(2)) : 0;
  const avgCandidateDailyAmount =
    candidateCount > 0
      ? Number(
          (
            candidates.reduce((sum, item) => sum + toNumber(item.avgDailyAmount), 0) /
            candidateCount
          ).toFixed(2)
        )
      : 0;
  const avgCandidateMonthlyTxnCount =
    candidateCount > 0
      ? Number(
          (
            candidates.reduce((sum, item) => sum + toNumber(item.avgMonthlyTxnCount), 0) /
            candidateCount
          ).toFixed(2)
        )
      : 0;

  const collegeMap = new Map<
    string,
    {
      totalStudents: number;
      candidateCount: number;
    }
  >();
  const gradeMap = new Map<
    string,
    {
      totalStudents: number;
      candidateCount: number;
    }
  >();

  for (const row of rows) {
    const collegeName = row.student.collegeName?.trim() || "未知学院";
    const grade = row.student.grade?.trim() || "未知年级";

    const collegeBucket = collegeMap.get(collegeName) ?? {
      totalStudents: 0,
      candidateCount: 0,
    };
    collegeBucket.totalStudents += 1;
    if (row.isCandidate) {
      collegeBucket.candidateCount += 1;
    }
    collegeMap.set(collegeName, collegeBucket);

    const gradeBucket = gradeMap.get(grade) ?? {
      totalStudents: 0,
      candidateCount: 0,
    };
    gradeBucket.totalStudents += 1;
    if (row.isCandidate) {
      gradeBucket.candidateCount += 1;
    }
    gradeMap.set(grade, gradeBucket);
  }

  const collegeItems = Array.from(collegeMap.entries())
    .map(([collegeName, item]) => ({
      collegeName,
      totalStudents: item.totalStudents,
      candidateCount: item.candidateCount,
      candidateRatio:
        item.totalStudents > 0
          ? Number(((item.candidateCount / item.totalStudents) * 100).toFixed(2))
          : 0,
    }))
    .sort((left, right) => {
      if (right.candidateCount !== left.candidateCount) {
        return right.candidateCount - left.candidateCount;
      }
      return left.collegeName.localeCompare(right.collegeName, "zh-Hans-CN", {
        sensitivity: "base",
      });
    });

  const gradeItems = Array.from(gradeMap.entries())
    .map(([grade, item]) => ({
      grade,
      totalStudents: item.totalStudents,
      candidateCount: item.candidateCount,
      candidateRatio:
        item.totalStudents > 0
          ? Number(((item.candidateCount / item.totalStudents) * 100).toFixed(2))
          : 0,
    }))
    .sort((left, right) => {
      if (right.candidateCount !== left.candidateCount) {
        return right.candidateCount - left.candidateCount;
      }
      return left.grade.localeCompare(right.grade, "zh-Hans-CN", {
        sensitivity: "base",
      });
    });

  return {
    totalStudents,
    candidateCount,
    candidateRatio,
    avgCandidateDailyAmount,
    avgCandidateMonthlyTxnCount,
    collegeItems,
    gradeItems,
  };
}

export function buildCollegeRunReportText(input: {
  runNo: string;
  taskName: string;
  taskStartDate: string;
  taskEndDate: string;
  collegeCodes: string[];
  snapshot: CollegeRunReportSnapshot;
}) {
  const collegeList =
    input.collegeCodes.length > 0 ? input.collegeCodes.join("、") : "未绑定学院";
  const topCollegeText =
    input.snapshot.collegeItems.length > 0
      ? input.snapshot.collegeItems
          .slice(0, 5)
          .map(
            (item) =>
              `- ${item.collegeName}：候选 ${item.candidateCount} / 总计 ${item.totalStudents}（${item.candidateRatio}%）`
          )
          .join("\n")
      : "- 暂无学院维度数据";
  const topGradeText =
    input.snapshot.gradeItems.length > 0
      ? input.snapshot.gradeItems
          .slice(0, 5)
          .map(
            (item) =>
              `- ${item.grade}：候选 ${item.candidateCount} / 总计 ${item.totalStudents}（${item.candidateRatio}%）`
          )
          .join("\n")
      : "- 暂无年级维度数据";

  return [
    "# 学院简版报告（仅授权学院）",
    "",
    "## 统计范围",
    `- 批次号：${input.runNo}`,
    `- 任务名称：${input.taskName}`,
    `- 任务区间：${input.taskStartDate} ~ ${input.taskEndDate}`,
    `- 授权学院编码：${collegeList}`,
    "",
    "## 结果概览",
    `- 纳入统计学生数：${input.snapshot.totalStudents}`,
    `- 候选人数：${input.snapshot.candidateCount}`,
    `- 候选占比：${input.snapshot.candidateRatio}%`,
    `- 候选人群日均消费均值：${input.snapshot.avgCandidateDailyAmount} 元`,
    `- 候选人群月均消费笔数均值：${input.snapshot.avgCandidateMonthlyTxnCount} 笔`,
    "",
    "## 学院分布（Top5）",
    topCollegeText,
    "",
    "## 年级分布（Top5）",
    topGradeText,
    "",
    "## 管理建议",
    "- 建议结合学院资助老师线下核验，优先复核候选占比高的年级与学院。",
    "- 若候选人数偏少，请复查任务区间和规则阈值设置是否符合当前业务口径。",
    "- 本报告仅基于授权学院范围生成，不包含全校汇总结论。",
  ].join("\n");
}
