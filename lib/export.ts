import { ExportType } from "@prisma/client";
import { promises as fs } from "node:fs";
import path from "node:path";

import { prisma } from "@/lib/prisma";

const EXPORT_BASE_DIR = path.join(process.cwd(), "tmp", "exports");

function escapeCsvCell(value: unknown) {
  if (value === null || value === undefined) {
    return "";
  }

  const text = String(value);
  if (text.includes(",") || text.includes("\"") || text.includes("\n")) {
    return `"${text.replaceAll("\"", "\"\"")}"`;
  }

  return text;
}

function buildCsv(headers: string[], rows: unknown[][]) {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return `${lines.join("\n")}\n`;
}

function ensureInsideExportDir(filePath: string) {
  const absolutePath = path.isAbsolute(filePath)
    ? filePath
    : path.resolve(process.cwd(), filePath);
  const basePath = path.resolve(EXPORT_BASE_DIR);

  if (!absolutePath.startsWith(basePath)) {
    throw new Error("Invalid export file path.");
  }

  return absolutePath;
}

const summaryDimensionLabelMap: Record<string, string> = {
  COLLEGE: "学院",
  MAJOR: "专业",
  GRADE: "年级",
};

function isCounselorClassActive(value?: string | null) {
  const normalized = value?.trim().toLowerCase();
  return normalized === "1" || normalized === "true";
}

type CandidateListCsvOptions = {
  collegeCodes?: string[] | null;
  includeCounselor?: boolean;
};

export async function generateCandidateListCsv(
  runId: bigint,
  options: CandidateListCsvOptions = {}
) {
  const includeCounselor = options.includeCounselor !== false;
  const rows = await prisma.statTaskResult.findMany({
    where: {
      runId,
      isCandidate: true,
      student: options.collegeCodes
        ? {
            collegeCode: {
              in: options.collegeCodes,
            },
          }
        : undefined,
    },
    include: {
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
    orderBy: [{ avgDailyAmount: "asc" }, { avgMonthlyTxnCount: "desc" }],
  });

  const counselorNameByClass = new Map<string, { counselorName: string; isActive: boolean }>();
  if (includeCounselor) {
    const counselorKeys = Array.from(
      new Set(rows.map((item) => `${item.student.grade}::${item.student.className}`))
    );
    const counselorFilters = counselorKeys
      .map((key) => {
        const [grade, className] = key.split("::");
        if (!grade || !className) {
          return null;
        }
        return { grade, className };
      })
      .filter((item): item is { grade: string; className: string } => Boolean(item));
    const counselorRows =
      counselorFilters.length === 0
        ? []
        : await prisma.counselorClass.findMany({
            where: {
              OR: counselorFilters,
            },
            select: {
              grade: true,
              className: true,
              counselorName: true,
              isActive: true,
              updatedAt: true,
            },
            orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          });
    for (const row of counselorRows) {
      const key = `${row.grade}::${row.className}`;
      const active = isCounselorClassActive(row.isActive);
      const existing = counselorNameByClass.get(key);
      if (!existing) {
        counselorNameByClass.set(key, {
          counselorName: row.counselorName,
          isActive: active,
        });
        continue;
      }
      if (!existing.isActive && active) {
        counselorNameByClass.set(key, {
          counselorName: row.counselorName,
          isActive: true,
        });
      }
    }
  }

  const headers = [
    "批次ID",
    "学号",
    "姓名",
    "学院编码",
    "学院名称",
    "专业名称",
    "年级",
    "班级",
    ...(includeCounselor ? ["辅导员姓名"] : []),
    "总消费笔数",
    "总消费金额",
    "消费天数",
    "月均消费笔数",
    "日均消费金额",
  ];

  const csv = `\uFEFF${buildCsv(
    headers,
    rows.map((item) => [
      runId.toString(),
      item.student.studentNo,
      item.student.name,
      item.student.collegeCode,
      item.student.collegeName,
      item.student.majorName,
      item.student.grade,
      item.student.className,
      ...(includeCounselor
        ? [
            counselorNameByClass.get(`${item.student.grade}::${item.student.className}`)
              ?.counselorName ?? "",
          ]
        : []),
      item.totalTxnCount,
      item.totalAmount.toString(),
      item.consumeDays,
      item.avgMonthlyTxnCount.toString(),
      item.avgDailyAmount.toString(),
    ])
  )}`;

  return {
    csv,
    rowCount: rows.length,
  };
}

export async function generateExportFile(input: {
  jobId: bigint;
  runId: bigint;
  exportType: ExportType;
  collegeCodes?: string[] | null;
  includeCounselor?: boolean;
}) {
  await fs.mkdir(EXPORT_BASE_DIR, { recursive: true });

  const fileName = `run-${input.runId.toString()}-job-${input.jobId.toString()}-${input.exportType.toLowerCase()}-${Date.now()}.csv`;
  const relativePath = path.join("tmp", "exports", fileName);
  const absolutePath = ensureInsideExportDir(relativePath);

  if (input.exportType === ExportType.CANDIDATE_LIST) {
    const generated = await generateCandidateListCsv(input.runId, {
      collegeCodes: input.collegeCodes,
      includeCounselor: input.includeCounselor,
    });

    await fs.writeFile(absolutePath, generated.csv, "utf8");
    return {
      relativePath,
      rowCount: generated.rowCount,
    };
  }

  const summaryRows = await prisma.statTaskSummary.findMany({
    where: {
      runId: input.runId,
    },
    orderBy: [{ dimensionType: "asc" }, { candidateCount: "desc" }],
  });

  const summaryCsv = buildCsv(
    [
      "批次ID",
      "维度类型",
      "维度值",
      "匹配学生数",
      "学生总数",
    ],
    summaryRows.map((item) => [
      input.runId.toString(),
      summaryDimensionLabelMap[item.dimensionType] ?? item.dimensionType,
      item.dimensionValue,
      item.candidateCount,
      item.studentCount,
    ])
  );

  await fs.writeFile(absolutePath, summaryCsv, "utf8");

  return {
    relativePath,
    rowCount: summaryRows.length,
  };
}

export async function readExportFile(filePath: string) {
  const absolutePath = ensureInsideExportDir(filePath);
  return fs.readFile(absolutePath, "utf8");
}
