import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

type BuildRunAiReportDocxInput = {
  runNo: string;
  taskName: string;
  taskStartDate: string;
  taskEndDate: string;
  generatedAt: string;
  status: string;
  totalCandidates: number;
  successCount: number;
  failureCount: number;
  totalTokens: number;
  reportText: string;
};

function toHeadingLevel(level: number) {
  switch (level) {
    case 1:
      return HeadingLevel.HEADING_1;
    case 2:
      return HeadingLevel.HEADING_2;
    case 3:
      return HeadingLevel.HEADING_3;
    case 4:
      return HeadingLevel.HEADING_4;
    case 5:
      return HeadingLevel.HEADING_5;
    default:
      return HeadingLevel.HEADING_6;
  }
}

function stripMarkdownEscapes(text: string) {
  return text.replace(/\\([\\`*_{}\[\]()#+\-.!>~|])/g, "$1");
}

function parseInlineMarkdownRuns(rawText: string): TextRun[] {
  const text = stripMarkdownEscapes(rawText);
  const tokenRegex =
    /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|`([^`]+)`|\*([^*\n]+)\*|_([^_\n]+)_/g;
  const runs: TextRun[] = [];
  let cursor = 0;

  const pushPlain = (value: string) => {
    const cleaned = value;
    if (!cleaned) return;
    runs.push(new TextRun(cleaned));
  };

  for (const match of text.matchAll(tokenRegex)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      pushPlain(text.slice(cursor, index));
    }

    if (match[1] && match[2]) {
      runs.push(
        new TextRun({
          text: match[1].trim(),
          color: "2563EB",
          underline: {},
        })
      );
      runs.push(new TextRun(`（${match[2].trim()}）`));
    } else if (match[3] || match[4]) {
      runs.push(
        new TextRun({
          text: (match[3] || match[4] || "").trim(),
          bold: true,
        })
      );
    } else if (match[5]) {
      runs.push(
        new TextRun({
          text: match[5].trim(),
          strike: true,
        })
      );
    } else if (match[6]) {
      runs.push(
        new TextRun({
          text: match[6],
          font: "Consolas",
          color: "0F172A",
        })
      );
    } else if (match[7] || match[8]) {
      runs.push(
        new TextRun({
          text: (match[7] || match[8] || "").trim(),
          italics: true,
        })
      );
    }

    cursor = index + match[0].length;
  }

  if (cursor < text.length) {
    pushPlain(text.slice(cursor));
  }

  return runs.length > 0 ? runs : [new TextRun(text)];
}

function parseMarkdownTableRow(rawLine: string): string[] | null {
  const line = rawLine.trim();
  if (!line.includes("|")) {
    return null;
  }

  let content = line;
  if (content.startsWith("|")) {
    content = content.slice(1);
  }
  if (content.endsWith("|")) {
    content = content.slice(0, -1);
  }

  const cells = content.split("|").map((part) => part.trim());
  if (cells.length <= 1) {
    return null;
  }
  return cells;
}

function isMarkdownTableSeparator(rawLine: string) {
  const row = parseMarkdownTableRow(rawLine);
  if (!row) return false;
  return row.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s+/g, "")));
}

function buildMarkdownTable(rows: string[][]): Table {
  const columnCount = Math.max(1, ...rows.map((row) => row.length));

  return new Table({
    width: {
      size: 100,
      type: WidthType.PERCENTAGE,
    },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
      bottom: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
      left: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
      right: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "E2E8F0" },
      insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "E2E8F0" },
    },
    rows: rows.map((rawRow, rowIndex) => {
      const row = Array.from({ length: columnCount }).map((_, index) => rawRow[index] ?? "");

      return new TableRow({
        children: row.map((cellText) => {
          const runs =
            rowIndex === 0
              ? [new TextRun({ text: stripMarkdownEscapes(cellText), bold: true })]
              : parseInlineMarkdownRuns(cellText);

          return new TableCell({
            children: [
              new Paragraph({
                spacing: { before: 60, after: 60 },
                children: runs,
              }),
            ],
          });
        }),
      });
    }),
  });
}

function normalizeReportBlocks(reportText: string): Array<Paragraph | Table> {
  const normalized = reportText.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return [
      new Paragraph({
        spacing: { after: 160 },
        children: [new TextRun("暂无报告正文。")],
      }),
    ];
  }

  const lines = normalized.split("\n");
  const blocks: Array<Paragraph | Table> = [];
  let index = 0;
  let lastWasSpacer = false;

  const pushSpacer = () => {
    if (lastWasSpacer) return;
    blocks.push(
      new Paragraph({
        spacing: { after: 120 },
      })
    );
    lastWasSpacer = true;
  };

  while (index < lines.length) {
    const rawLine = lines[index] ?? "";
    const line = rawLine.trim();

    if (!line) {
      pushSpacer();
      index += 1;
      continue;
    }

    // 代码块
    if (/^```/.test(line)) {
      index += 1;
      const codeLines: string[] = [];
      while (index < lines.length && !/^```/.test((lines[index] ?? "").trim())) {
        codeLines.push(lines[index] ?? "");
        index += 1;
      }
      if (index < lines.length) {
        index += 1;
      }
      if (codeLines.length === 0) {
        codeLines.push("");
      }
      for (const codeLine of codeLines) {
        blocks.push(
          new Paragraph({
            indent: { left: 320 },
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: codeLine || " ",
                font: "Consolas",
                color: "334155",
                size: 20,
              }),
            ],
          })
        );
      }
      blocks.push(new Paragraph({ spacing: { after: 120 } }));
      lastWasSpacer = true;
      continue;
    }

    // Markdown 表格
    const headerRow = parseMarkdownTableRow(line);
    const separatorLine = lines[index + 1] ?? "";
    if (headerRow && isMarkdownTableSeparator(separatorLine)) {
      const rows: string[][] = [headerRow];
      index += 2;
      while (index < lines.length) {
        const row = parseMarkdownTableRow(lines[index] ?? "");
        if (!row) break;
        rows.push(row);
        index += 1;
      }
      blocks.push(buildMarkdownTable(rows));
      blocks.push(new Paragraph({ spacing: { after: 140 } }));
      lastWasSpacer = true;
      continue;
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      blocks.push(
        new Paragraph({
          heading: toHeadingLevel(headingMatch[1].length),
          spacing: { before: 180, after: 120 },
          children: parseInlineMarkdownRuns(headingMatch[2].trim()),
        })
      );
      lastWasSpacer = false;
      index += 1;
      continue;
    }

    const blockquoteMatch = line.match(/^>\s*(.+)$/);
    if (blockquoteMatch) {
      blocks.push(
        new Paragraph({
          indent: { left: 260 },
          spacing: { after: 120 },
          children: [
            new TextRun({
              text: "「",
              italics: true,
              color: "64748B",
            }),
            ...parseInlineMarkdownRuns(blockquoteMatch[1].trim()),
            new TextRun({
              text: "」",
              italics: true,
              color: "64748B",
            }),
          ],
        })
      );
      lastWasSpacer = false;
      index += 1;
      continue;
    }

    const bulletMatch = line.match(/^[-*+]\s+(.+)$/);
    if (bulletMatch) {
      blocks.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 100 },
          children: parseInlineMarkdownRuns(bulletMatch[1].trim()),
        })
      );
      lastWasSpacer = false;
      index += 1;
      continue;
    }

    const numberedMatch = line.match(/^(\d+)[.)]\s+(.+)$/);
    if (numberedMatch) {
      blocks.push(
        new Paragraph({
          spacing: { after: 110 },
          children: [
            new TextRun({
              text: `${numberedMatch[1]}. `,
              bold: true,
            }),
            ...parseInlineMarkdownRuns(numberedMatch[2].trim()),
          ],
        })
      );
      lastWasSpacer = false;
      index += 1;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      blocks.push(
        new Paragraph({
          spacing: { before: 100, after: 140 },
          alignment: AlignmentType.CENTER,
          children: [new TextRun({ text: "──────────", color: "94A3B8" })],
        })
      );
      lastWasSpacer = false;
      index += 1;
      continue;
    }

    blocks.push(
      new Paragraph({
        spacing: { after: 120 },
        children: parseInlineMarkdownRuns(line),
      })
    );
    lastWasSpacer = false;
    index += 1;
  }

  return blocks;
}

function buildMetadataParagraph(label: string, value: string) {
  return new Paragraph({
    spacing: { after: 120 },
    children: [
      new TextRun({
        text: `${label}：`,
        bold: true,
      }),
      new TextRun(value),
    ],
  });
}

export async function buildRunAiReportDocx(input: BuildRunAiReportDocxInput) {
  const metadataParagraphs = [
    buildMetadataParagraph("批次号", input.runNo),
    buildMetadataParagraph("任务名称", input.taskName),
    buildMetadataParagraph("任务区间", `${input.taskStartDate} ~ ${input.taskEndDate}`),
    buildMetadataParagraph("生成时间", input.generatedAt),
    buildMetadataParagraph("处理状态", input.status),
    buildMetadataParagraph(
      "候选人数",
      `${input.totalCandidates}（成功 ${input.successCount}，失败 ${input.failureCount}）`
    ),
    buildMetadataParagraph("总 Tokens", String(input.totalTokens)),
  ];

  const reportBlocks = normalizeReportBlocks(input.reportText);

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: "Microsoft YaHei",
            size: 22,
            color: "1F2937",
          },
          paragraph: {
            spacing: {
              line: 320,
            },
          },
        },
      },
    },
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.TITLE,
            alignment: AlignmentType.CENTER,
            spacing: { after: 260 },
            children: [new TextRun("执行批次 AI 总结报告")],
          }),
          ...metadataParagraphs,
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 220, after: 140 },
            children: [new TextRun("总结报告正文")],
          }),
          ...reportBlocks,
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}
