import { LlmUsageCallType, LlmUsageTriggerSource } from "@prisma/client";
import { createOpenAI } from "@ai-sdk/openai";
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateObject,
  generateText,
  safeValidateUIMessages,
  stepCountIs,
  streamText,
  type UIMessage,
} from "ai";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest } from "@/lib/authz";
import {
  isEmptyCollegeScope,
  resolveScopedRunAccess,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import {
  buildCollegeCandidateList,
  buildCounselorClassLoadTopCard,
  buildCounselorCollegeDistributionCard,
  buildCounselorOverviewCard,
  buildCounselorStudentLoadTopCard,
  buildRunCandidateStructureCard,
  buildDownloadActionsCard,
  buildRunSummaryCard,
  buildStudentCandidateDiagnosis,
  buildStudentConsumptionRangeCard,
  buildStudentLookupCard,
  buildStudentNonCandidateExplainCard,
  buildStudentTrendChartCard,
  buildTransactionsDataRangeCard,
  buildTransactionsMonthlyTrendCard,
  buildViewerProfileCard,
  buildStudentsCollegeDistributionCard,
  buildStudentsCollegeQueryCard,
  buildStudentsGradeDistributionCard,
  buildStudentsGradeQueryCard,
  buildStudentsOverviewCard,
  resolveContextRunId,
} from "@/lib/chat-tools";
import { appendAssistantChatMessage, appendUserChatMessage } from "@/lib/chat-storage";
import { readModelConfigPublicView, resolveLlmConnection } from "@/lib/llm-config-store";
import { prisma } from "@/lib/prisma";
import { fail } from "@/lib/stat/http";

const requestSchema = z.object({
  messages: z.array(z.any()).default([]),
  sessionId: z.string().trim().min(1).nullable().optional(),
  trigger: z
    .enum([
      "submit-message",
      "regenerate-message",
      "submit-user-message",
      "regenerate-assistant-message",
    ])
    .optional(),
  messageId: z.string().trim().min(1).nullable().optional(),
  pageContext: z
    .object({
      pathname: z.string().trim().min(1).nullable().optional(),
      runId: z.string().trim().min(1).nullable().optional(),
      studentNo: z.string().trim().min(1).nullable().optional(),
    })
    .optional(),
});

const DEFAULT_CHAT_PROMPT = `
你是“精准资助服务系统”的内置助手。请使用简体中文，回答务必准确、简洁、可执行。

约束：
1) 不编造系统中不存在的数据；如果需要数据，请调用工具。
2) 只要可用，优先返回结构化卡片，不要只给纯文本。
3) 先做意图判断：能命中工具就调用工具；无法命中时再输出文本回答。
4) 优先“选择题式引导”：当信息不完整时，返回可确认的候选项与下一步建议，而不是长段解释。
5) 对敏感配置与密钥只做安全提醒，不输出明文。
6) 仅基于当前系统数据回答，不引用外部来源。
7) 不要输出技术实现细节、堆栈或报错原文；失败时给用户可执行的下一步建议。
8) 场景化感知当前页面：默认优先“名单与对象级问题”（名单下载、学生详情、未纳入原因、指定学生消费），减少不必要的分布统计。
9) 用户问题可跨页面提问，仍需正常响应，不要因为页面不同而拒答。
10) 对“身份/角色/数据区间/截止日期”这类问法，优先调用对应工具卡片返回，不要改写成其他趋势卡片。
11) 不要依赖固定问句模板，基于语义理解进行路由。

当前页面上下文（JSON）：
{{page_context}}

当前优先批次上下文（JSON）：
{{latest_run_context}}

当前登录用户上下文（JSON）：
{{viewer_context}}
`.trim();

const CHAT_ROUTING_APPENDIX = `
[路由补充约束]
1) 优先组件输出：若存在可调用工具，优先调用工具返回结构化组件。
2) 辅导员带班页问题优先走 counselor-* 工具（总览/带学生数Top/带学生Top/学院比例）。
3) 数据区间类问题（原始数据区间/截止日期/到哪一天）必须走 transactions-data-range-card。
4) 月度趋势类问题才走 transactions-monthly-trend-card。
5) 学生相关问题如果学生身份不明确，优先触发 student-lookup-card 做二次确认。
6) 当工具结果可用时，不重复输出冗长解释文本。
7) 对“为什么未被纳入资助关注/未命中原因”优先使用 student-non-candidate-explain-card。
8) 默认优先名单与对象级问题：download-actions-card / student-lookup-card / student-non-candidate-explain-card / student-consumption-range-card。
9) 学院比例、年级分布、全局统计类卡片仅在用户明确提出时返回，不主动扩展。
10) 用户提到“贫困生/候选人/候选名单”时，优先识别是否在问“某学生判定原因”或“某学院名单”；仅在明确“下载/导出”时才返回 download-actions-card。
`.trim();

const STUDENT_SECOND_PASS_TRIGGER_PATTERN =
  /学号|同学|学生详情|学生信息|个人画像|消费|趋势|30天|本月|今年|未命中原因|未认定原因|未被纳入资助关注|贫困生|候选|隐形贫困/u;

const CANDIDATE_TOPIC_PATTERN = /贫困生|候选人|候选学生|候选名单|资助名单|认定名单|资助关注|候选/u;
const CANDIDATE_STRUCTURE_PATTERN = /比例|占比|分布|结构|构成|按学院|按年级/u;
const RUN_STRUCTURE_PATTERN =
  /(批次|执行|运行|匹配).*(比例|占比|分布|结构|构成)|(比例|占比|分布|结构|构成).*(批次|执行|运行|匹配)/u;
const CANDIDATE_NON_CANDIDATE_REASON_PATTERN =
  /(为什么|为何|为啥).*(未被纳入资助关注|未命中|未认定|不是候选|不是贫困生)/u;
const STUDENT_OBJECT_PATTERN = /学号|同学|消费|趋势|画像|详情|30天|本月|今年/u;
const DOWNLOAD_INTENT_PATTERN =
  /下载|导出|csv|docx|word|文件|下载入口|导出入口|总结报告|报告预览|报告入口/u;
const STUDENT_CANDIDATE_DIAGNOSIS_PATTERN =
  /(为什么|为何|为啥).*(贫困生|候选|资助关注)|是不是.*(贫困生|候选|隐形贫困)|是否.*(贫困生|候选|隐形贫困)|(贫困生|候选).*(吗|原因)/u;
const COLLEGE_CANDIDATE_LIST_PATTERN =
  /([一-龥A-Za-z0-9]{2,24}学院).*(有哪些|名单|列表|隐形贫困生|贫困生|候选)|有哪些.*([一-龥A-Za-z0-9]{2,24}学院).*(隐形贫困生|贫困生|候选)/u;
const COLLEGE_NAME_PATTERN = /([一-龥A-Za-z0-9]{2,24}学院)/u;
const CHITCHAT_PATTERN = /^(你好|您好|hello|hi|嗨|谢谢|辛苦了|你是谁|你能做什么)[\s！!。？?]*$/iu;
const VIEWER_PROFILE_PATTERN = /^(我是谁|我的角色|我的权限|我的账号|我的身份)/u;
const COUNSELOR_OVERVIEW_PATTERN = /(辅导员).*(总数|数量|班级总数|班级数|带班)/u;
const COUNSELOR_CLASS_TOP_PATTERN =
  /((辅导员).*(带班|带学生数)|(带班|带学生数).*(辅导员)).*(top|前|最多|排行|\d+)/iu;
const COUNSELOR_STUDENT_TOP_PATTERN =
  /((辅导员).*(带学生人数)|(带学生人数).*(辅导员)).*(top|前|最多|排行|\d+)/iu;
const COUNSELOR_COLLEGE_DIST_PATTERN =
  /((辅导员).*(学院)|(学院).*(辅导员)).*(比例|占比|分布)/u;
const STUDENTS_OVERVIEW_PATTERN = /(学生).*(总数|数量|规模)|总学生数/u;
const STUDENTS_GRADE_DIST_PATTERN = /(学生|年级).*(年级|比例|占比|分布)/u;
const STUDENTS_GRADE_QUERY_PATTERN =
  /(查看|查询|统计)?\s*(20\d{2}|\d{2})\s*级.*学生|学生.*(20\d{2}|\d{2})\s*级/u;
const STUDENTS_COLLEGE_DIST_PATTERN = /(学生).*(学院).*(比例|占比|分布|结构)/u;
const STUDENTS_COLLEGE_QUERY_PATTERN = /([一-龥A-Za-z0-9]{2,24}学院).*(学生|名单|情况)|学生.*([一-龥A-Za-z0-9]{2,24}学院)/u;
const CONSUMPTION_RANGE_PATTERN = /过去30天|近30天|最近30天|本月|这个月|当月|今年|全年/u;
const INTENT_MIN_CONFIDENCE = 0.62;

function parseRunId(runIdText?: string | null) {
  const trimmed = runIdText?.trim();
  if (!trimmed) {
    return null;
  }

  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
}

function isExplicitCandidateStructureRequest(text: string) {
  const normalized = text.trim();
  if (!normalized) {
    return false;
  }
  return (
    (CANDIDATE_TOPIC_PATTERN.test(normalized) && CANDIDATE_STRUCTURE_PATTERN.test(normalized)) ||
    RUN_STRUCTURE_PATTERN.test(normalized)
  );
}

function shouldPreferCandidateList(text: string) {
  const normalized = text.trim();
  if (!normalized) {
    return false;
  }
  if (!CANDIDATE_TOPIC_PATTERN.test(normalized)) {
    return false;
  }
  if (CANDIDATE_STRUCTURE_PATTERN.test(normalized)) {
    return false;
  }
  if (CANDIDATE_NON_CANDIDATE_REASON_PATTERN.test(normalized)) {
    return false;
  }
  if (STUDENT_OBJECT_PATTERN.test(normalized)) {
    return false;
  }
  return true;
}

function pickMessageText(parts: Array<{ type?: unknown; text?: unknown }>) {
  return parts
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => (part.text as string).trim())
    .filter(Boolean)
    .join("\n");
}

function summarizeUiMessageForModel(message: UIMessage) {
  const textSegments: string[] = [];
  let hasToolOutput = false;

  for (const part of message.parts ?? []) {
    const candidate = part as { type?: unknown; text?: unknown };
    if (candidate.type === "text" && typeof candidate.text === "string") {
      const normalizedText = candidate.text.trim();
      if (normalizedText) {
        textSegments.push(normalizedText);
      }
      continue;
    }

    if (typeof candidate.type === "string" && candidate.type.startsWith("tool-")) {
      hasToolOutput = true;
    }
  }

  const text = textSegments.join("\n").trim();
  if (text) {
    return text;
  }

  if (message.role === "assistant" && hasToolOutput) {
    return "（上一条回复已返回结构化结果卡片）";
  }

  return "";
}

function toTextOnlyModelMessages(messages: UIMessage[]) {
  return messages
    .map((message) => {
      const content = summarizeUiMessageForModel(message);
      if (!content) {
        return null;
      }
      return {
        role: message.role,
        content,
      };
    })
    .filter(
      (
        message
      ): message is {
        role: "user" | "assistant";
        content: string;
      } => Boolean(message)
    );
}

function normalizeRawUiMessages(rawMessages: unknown[]): UIMessage[] {
  const normalized: UIMessage[] = [];

  for (const [index, raw] of rawMessages.entries()) {
    const message = raw as {
      id?: unknown;
      role?: unknown;
      parts?: unknown;
    };
    if (message.role !== "user" && message.role !== "assistant") {
      continue;
    }

    const parts = Array.isArray(message.parts)
      ? message.parts
          .map((part) => {
            const candidate = part as { type?: unknown; text?: unknown };
            if (candidate.type !== "text" || typeof candidate.text !== "string") {
              return null;
            }
            const text = candidate.text.trim();
            if (!text) {
              return null;
            }
            return { type: "text" as const, text };
          })
          .filter((part): part is { type: "text"; text: string } => Boolean(part))
      : [];

    if (parts.length === 0) {
      continue;
    }

    normalized.push({
      id: typeof message.id === "string" ? message.id : `msg-${index}`,
      role: message.role,
      parts,
    } satisfies UIMessage);
  }

  return normalized;
}

function formatChatSystemPrompt(input: {
  template: string;
  pageContext: unknown;
  latestRunContext: unknown;
  viewerContext?: unknown;
}) {
  const template = input.template.trim() || DEFAULT_CHAT_PROMPT;
  const mergedTemplate = `${template}\n\n${CHAT_ROUTING_APPENDIX}`.trim();
  const pageContextJson = JSON.stringify(input.pageContext ?? {}, null, 2);
  const latestRunContextJson = JSON.stringify(input.latestRunContext ?? {}, null, 2);
  const viewerContextJson = JSON.stringify(input.viewerContext ?? {}, null, 2);

  return mergedTemplate
    .replace(/\{\{\s*page_context\s*\}\}/g, pageContextJson)
    .replace(/\{\{\s*latest_run_context\s*\}\}/g, latestRunContextJson)
    .replace(/\{\{\s*viewer_context\s*\}\}/g, viewerContextJson);
}

function summarizeErrorMessage(error: unknown) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : (() => {
            try {
              return JSON.stringify(error);
            } catch {
              return "Unknown error";
            }
          })();
  if (/401|403|unauthor/i.test(message)) {
    return "模型调用失败，请检查 API Key 权限。";
  }
  if (/404/i.test(message)) {
    return "模型调用失败，请检查模型 ID 或网关地址。";
  }
  if (/timeout|timed out|network|fetch/i.test(message)) {
    return "模型调用超时或网络不可达，请稍后重试。";
  }
  if (/^请先/.test(message) || /无法解密/.test(message)) {
    return message;
  }
  return "智能助手暂时不可用，请稍后重试。";
}

function isSubmitTrigger(
  trigger:
    | "submit-message"
    | "regenerate-message"
    | "submit-user-message"
    | "regenerate-assistant-message"
    | undefined
) {
  return trigger === "submit-message" || trigger === "submit-user-message";
}

type AutoToolIntent =
  | { kind: "run-summary-card" }
  | { kind: "run-candidate-structure-card" }
  | { kind: "counselor-overview-card" }
  | { kind: "counselor-class-load-top-card" }
  | { kind: "counselor-student-load-top-card" }
  | { kind: "counselor-college-distribution-card" }
  | { kind: "transactions-monthly-trend-card" }
  | { kind: "transactions-data-range-card" }
  | { kind: "download-actions-card" }
  | { kind: "viewer-profile-card" }
  | { kind: "student-trend-chart-card"; studentNo: string | null; studentName: string | null }
  | { kind: "students-overview-card" }
  | { kind: "students-college-distribution-card" }
  | { kind: "students-college-query-card"; collegeName: string | null }
  | { kind: "students-grade-distribution-card" }
  | { kind: "students-grade-query-card"; grade: string | null }
  | { kind: "student-lookup-card"; studentNo: string | null; studentName: string | null }
  | {
      kind: "student-non-candidate-explain-card";
      studentNo: string | null;
      studentName: string | null;
    }
  | {
      kind: "student-consumption-range-card";
      studentNo: string | null;
      studentName: string | null;
      rangeType: "last30d" | "month" | "year";
      year: number | null;
      month: number | null;
    }
  | {
      kind: "student-candidate-diagnosis";
      studentNo: string | null;
      studentName: string | null;
    }
  | {
      kind: "college-candidate-list";
      collegeName: string | null;
      page: number;
    };

type IntentDomain = "business" | "system" | "chitchat" | "out_of_scope";
type IntentAction =
  | "clarify"
  | "chitchat"
  | "viewer_profile"
  | "run_summary"
  | "run_structure"
  | "download_actions"
  | "student_lookup"
  | "student_consumption"
  | "student_trend"
  | "student_candidate_diagnosis"
  | "college_candidate_list"
  | "students_overview"
  | "students_college_distribution"
  | "students_college_query"
  | "students_grade_distribution"
  | "students_grade_query"
  | "transactions_data_range"
  | "transactions_monthly_trend"
  | "counselor_overview"
  | "counselor_class_top"
  | "counselor_student_top"
  | "counselor_college_distribution";

type AutoToolName =
  | "run-summary-card"
  | "run-candidate-structure-card"
  | "counselor-overview-card"
  | "counselor-class-load-top-card"
  | "counselor-student-load-top-card"
  | "counselor-college-distribution-card"
  | "transactions-monthly-trend-card"
  | "transactions-data-range-card"
  | "download-actions-card"
  | "viewer-profile-card"
  | "student-trend-chart-card"
  | "students-overview-card"
  | "students-college-distribution-card"
  | "students-college-query-card"
  | "students-grade-distribution-card"
  | "students-grade-query-card"
  | "student-lookup-card"
  | "student-non-candidate-explain-card"
  | "student-consumption-range-card";

const modelIntentSchema = z.object({
  tool: z
    .enum([
      "none",
      "run-summary-card",
      "run-candidate-structure-card",
      "counselor-overview-card",
      "counselor-class-load-top-card",
      "counselor-student-load-top-card",
      "counselor-college-distribution-card",
      "transactions-monthly-trend-card",
      "transactions-data-range-card",
      "download-actions-card",
      "viewer-profile-card",
      "student-trend-chart-card",
      "students-overview-card",
      "students-college-distribution-card",
      "students-college-query-card",
      "students-grade-distribution-card",
      "students-grade-query-card",
      "student-lookup-card",
      "student-non-candidate-explain-card",
      "student-consumption-range-card",
      "student-candidate-diagnosis",
      "college-candidate-list",
    ])
    .default("none"),
  confidence: z.number().min(0).max(1).default(0),
  intentDomain: z.enum(["business", "system", "chitchat", "out_of_scope"]).nullable().optional(),
  intentAction: z.string().trim().min(1).nullable().optional(),
  studentNo: z.string().trim().min(1).nullable().optional(),
  studentName: z.string().trim().min(1).nullable().optional(),
  collegeName: z.string().trim().min(1).nullable().optional(),
  grade: z.string().trim().min(1).nullable().optional(),
  page: z.number().int().min(1).max(999).nullable().optional(),
  rangeType: z.enum(["last30d", "month", "year"]).nullable().optional(),
  year: z.number().int().min(2000).max(2100).nullable().optional(),
  month: z.number().int().min(1).max(12).nullable().optional(),
});

function extractStudentNo(text: string) {
  const match = text.match(/\b\d{5,20}\b/);
  return match?.[0] ?? null;
}

function extractRecentStudentNo(messages: UIMessage[]) {
  const candidates = [...messages].reverse().filter((item) => item.role === "user");
  for (const item of candidates) {
    const text = pickMessageText(item.parts ?? []);
    const studentNo = extractStudentNo(text);
    if (studentNo) {
      return studentNo;
    }
  }
  return null;
}

function normalizeStudentIdentity(input: { studentNo?: string | null; studentName?: string | null }) {
  const studentNo = input.studentNo?.trim() || null;
  const studentName = input.studentName?.trim() || null;
  return { studentNo, studentName };
}

function normalizeLikelyPage(text: string) {
  const matched = text.match(/第\s*(\d{1,3})\s*页/u);
  if (!matched?.[1]) {
    return 1;
  }
  const parsed = Number.parseInt(matched[1], 10);
  if (!Number.isFinite(parsed)) {
    return 1;
  }
  return Math.min(999, Math.max(1, parsed));
}

function extractLikelyCollegeName(text: string) {
  const matched = text.match(COLLEGE_NAME_PATTERN);
  return matched?.[1]?.trim() || null;
}

function extractLikelyStudentName(text: string) {
  const patterns = [
    /([一-龥]{2,8})(?:同学|学生)?(?:为什么|为何|为啥).*(贫困生|候选|资助关注|隐形贫困)/u,
    /([一-龥]{2,8})(?:同学|学生)?(?:是|属于).*(贫困生|候选|隐形贫困)/u,
    /(?:为什么|为何|为啥)([一-龥]{2,8})(?:同学|学生)?.*(贫困生|候选|资助关注|隐形贫困)/u,
  ];
  for (const pattern of patterns) {
    const matched = text.match(pattern);
    if (matched?.[1]) {
      return matched[1].trim();
    }
  }
  return null;
}

function inferIntentDomain(
  decision: z.infer<typeof modelIntentSchema>,
  text: string
): IntentDomain {
  if (decision.intentDomain) {
    return decision.intentDomain;
  }
  if (decision.tool === "viewer-profile-card") {
    return "system";
  }
  if (decision.tool === "none" && CHITCHAT_PATTERN.test(text.trim())) {
    return "chitchat";
  }
  if (decision.tool === "none") {
    return "out_of_scope";
  }
  return "business";
}

function inferIntentAction(
  decision: z.infer<typeof modelIntentSchema>,
  text: string
): IntentAction {
  const normalized = text.trim();
  if (decision.intentAction && decision.intentAction.trim()) {
    return decision.intentAction.trim() as IntentAction;
  }
  switch (decision.tool) {
    case "run-summary-card":
      return "run_summary";
    case "run-candidate-structure-card":
      return "run_structure";
    case "download-actions-card":
      return "download_actions";
    case "viewer-profile-card":
      return "viewer_profile";
    case "student-trend-chart-card":
      return "student_trend";
    case "student-consumption-range-card":
      return "student_consumption";
    case "student-lookup-card":
      return "student_lookup";
    case "student-non-candidate-explain-card":
    case "student-candidate-diagnosis":
      return "student_candidate_diagnosis";
    case "college-candidate-list":
      return "college_candidate_list";
    case "students-overview-card":
      return "students_overview";
    case "students-college-distribution-card":
      return "students_college_distribution";
    case "students-college-query-card":
      return "students_college_query";
    case "students-grade-distribution-card":
      return "students_grade_distribution";
    case "students-grade-query-card":
      return "students_grade_query";
    case "transactions-data-range-card":
      return "transactions_data_range";
    case "transactions-monthly-trend-card":
      return "transactions_monthly_trend";
    case "counselor-overview-card":
      return "counselor_overview";
    case "counselor-class-load-top-card":
      return "counselor_class_top";
    case "counselor-student-load-top-card":
      return "counselor_student_top";
    case "counselor-college-distribution-card":
      return "counselor_college_distribution";
    default:
      return CHITCHAT_PATTERN.test(normalized) ? "chitchat" : "clarify";
  }
}

function validateIntentRelevance(input: {
  intent: AutoToolIntent;
  text: string;
}): { ok: boolean; reason?: string } {
  const normalized = input.text.trim();
  if (!normalized) {
    return { ok: false, reason: "empty_message" };
  }

  if (input.intent.kind === "download-actions-card" && !DOWNLOAD_INTENT_PATTERN.test(normalized)) {
    return { ok: false, reason: "download_keyword_missing" };
  }

  if (input.intent.kind === "run-summary-card" && shouldPreferCandidateList(normalized)) {
    return { ok: false, reason: "candidate_topic_need_entity" };
  }

  if (
    input.intent.kind === "run-candidate-structure-card" &&
    !isExplicitCandidateStructureRequest(normalized)
  ) {
    return { ok: false, reason: "structure_keyword_missing" };
  }

  if (input.intent.kind === "college-candidate-list" && !extractLikelyCollegeName(normalized)) {
    return { ok: false, reason: "college_entity_missing" };
  }

  if (
    input.intent.kind === "student-candidate-diagnosis" &&
    !STUDENT_CANDIDATE_DIAGNOSIS_PATTERN.test(normalized)
  ) {
    return { ok: false, reason: "student_diagnosis_keyword_missing" };
  }

  return { ok: true };
}

function mapModelIntentToAutoIntent(input: z.infer<typeof modelIntentSchema>): AutoToolIntent | null {
  const { studentNo, studentName } = normalizeStudentIdentity(input);
  switch (input.tool) {
    case "run-summary-card":
      return { kind: "run-summary-card" };
    case "run-candidate-structure-card":
      return { kind: "run-candidate-structure-card" };
    case "counselor-overview-card":
      return { kind: "counselor-overview-card" };
    case "counselor-class-load-top-card":
      return { kind: "counselor-class-load-top-card" };
    case "counselor-student-load-top-card":
      return { kind: "counselor-student-load-top-card" };
    case "counselor-college-distribution-card":
      return { kind: "counselor-college-distribution-card" };
    case "transactions-monthly-trend-card":
      return { kind: "transactions-monthly-trend-card" };
    case "transactions-data-range-card":
      return { kind: "transactions-data-range-card" };
    case "download-actions-card":
      return { kind: "download-actions-card" };
    case "viewer-profile-card":
      return { kind: "viewer-profile-card" };
    case "student-trend-chart-card":
      return {
        kind: "student-trend-chart-card",
        studentNo,
        studentName,
      };
    case "students-overview-card":
      return { kind: "students-overview-card" };
    case "students-college-distribution-card":
      return { kind: "students-college-distribution-card" };
    case "students-college-query-card":
      return {
        kind: "students-college-query-card",
        collegeName: input.collegeName?.trim() || null,
      };
    case "students-grade-distribution-card":
      return { kind: "students-grade-distribution-card" };
    case "students-grade-query-card":
      return {
        kind: "students-grade-query-card",
        grade: input.grade?.trim() || null,
      };
    case "student-lookup-card":
      return {
        kind: "student-lookup-card",
        studentNo,
        studentName,
      };
    case "student-non-candidate-explain-card":
      return {
        kind: "student-non-candidate-explain-card",
        studentNo,
        studentName,
      };
    case "student-consumption-range-card":
      return {
        kind: "student-consumption-range-card",
        studentNo,
        studentName,
        rangeType: input.rangeType ?? "last30d",
        year: input.year ?? null,
        month: input.month ?? null,
      };
    case "student-candidate-diagnosis":
      return {
        kind: "student-candidate-diagnosis",
        studentNo,
        studentName,
      };
    case "college-candidate-list":
      return {
        kind: "college-candidate-list",
        collegeName: input.collegeName?.trim() || null,
        page: input.page ?? 1,
      };
    default:
      return null;
  }
}

function fillIntentFieldsFromText(
  decision: z.infer<typeof modelIntentSchema>,
  userText: string
) {
  const updated = { ...decision };
  const normalized = userText.trim();
  const compact = normalized.toLowerCase().replace(/\s+/g, "");
  const studentNoFromText = extractStudentNo(normalized);
  const collegeNameFromText = extractLikelyCollegeName(normalized);
  const studentNameFromText = extractLikelyStudentName(normalized);

  if (VIEWER_PROFILE_PATTERN.test(normalized)) {
    updated.tool = "viewer-profile-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.95);
  } else if (COUNSELOR_COLLEGE_DIST_PATTERN.test(normalized)) {
    updated.tool = "counselor-college-distribution-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.9);
  } else if (COUNSELOR_STUDENT_TOP_PATTERN.test(normalized)) {
    updated.tool = "counselor-student-load-top-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.9);
  } else if (COUNSELOR_CLASS_TOP_PATTERN.test(normalized)) {
    updated.tool = "counselor-class-load-top-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.9);
  } else if (COUNSELOR_OVERVIEW_PATTERN.test(normalized)) {
    updated.tool = "counselor-overview-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.9);
  } else if (isExplicitCandidateStructureRequest(normalized)) {
    updated.tool = "run-candidate-structure-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.9);
  } else if (CANDIDATE_NON_CANDIDATE_REASON_PATTERN.test(normalized)) {
    updated.tool = "student-non-candidate-explain-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.9);
  } else if (COLLEGE_CANDIDATE_LIST_PATTERN.test(normalized) && collegeNameFromText) {
    updated.tool = "college-candidate-list";
    updated.collegeName = collegeNameFromText;
    updated.page = normalizeLikelyPage(normalized);
    updated.confidence = Math.max(updated.confidence ?? 0, 0.9);
  } else if (STUDENT_CANDIDATE_DIAGNOSIS_PATTERN.test(normalized)) {
    updated.tool = "student-candidate-diagnosis";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.9);
  } else if (
    /消费/u.test(normalized) &&
    CONSUMPTION_RANGE_PATTERN.test(normalized) &&
    !studentNoFromText &&
    !studentNameFromText
  ) {
    updated.tool = "student-lookup-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.86);
  } else if (STUDENTS_COLLEGE_DIST_PATTERN.test(normalized)) {
    updated.tool = "students-college-distribution-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.85);
  } else if (STUDENTS_GRADE_DIST_PATTERN.test(normalized) && /分布|比例|占比/u.test(normalized)) {
    updated.tool = "students-grade-distribution-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.85);
  } else if (STUDENTS_GRADE_QUERY_PATTERN.test(normalized)) {
    updated.tool = "students-grade-query-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.85);
  } else if (STUDENTS_COLLEGE_QUERY_PATTERN.test(normalized) && collegeNameFromText) {
    updated.tool = "students-college-query-card";
    updated.collegeName = collegeNameFromText;
    updated.confidence = Math.max(updated.confidence ?? 0, 0.85);
  } else if (STUDENTS_OVERVIEW_PATTERN.test(normalized)) {
    updated.tool = "students-overview-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.85);
  } else if (
    DOWNLOAD_INTENT_PATTERN.test(normalized) &&
    (shouldPreferCandidateList(normalized) || /总结报告|报告预览|报告入口/u.test(normalized))
  ) {
    updated.tool = "download-actions-card";
    updated.confidence = Math.max(updated.confidence ?? 0, 0.9);
  }

  if (updated.tool === "students-grade-query-card" && !updated.grade) {
    const matched = normalized.match(/(20\d{2}|\d{2})\s*级/);
    if (matched?.[1]) {
      updated.grade = matched[1];
    }
  }

  if (updated.tool === "students-college-query-card" && !updated.collegeName) {
    const matched = normalized.match(/([一-龥A-Za-z0-9]{2,24}学院)/u);
    if (matched?.[1]) {
      updated.collegeName = matched[1];
    }
  }

  if (updated.tool === "college-candidate-list" && !updated.collegeName && collegeNameFromText) {
    updated.collegeName = collegeNameFromText;
  }

  if (updated.tool === "college-candidate-list" && !updated.page) {
    updated.page = normalizeLikelyPage(normalized);
  }

  if (
    (updated.tool === "student-trend-chart-card" ||
      updated.tool === "student-consumption-range-card" ||
      updated.tool === "student-non-candidate-explain-card" ||
      updated.tool === "student-lookup-card" ||
      updated.tool === "student-candidate-diagnosis") &&
    !updated.studentNo &&
    studentNoFromText
  ) {
    updated.studentNo = studentNoFromText;
  }

  if (updated.tool === "student-consumption-range-card" && !updated.rangeType) {
    if (compact.includes("过去30天") || compact.includes("近30天") || compact.includes("最近30天")) {
      updated.rangeType = "last30d";
    } else if (compact.includes("本月") || compact.includes("这个月") || compact.includes("当月")) {
      updated.rangeType = "month";
    } else if (compact.includes("今年") || compact.includes("全年")) {
      updated.rangeType = "year";
    }
  }

  if (updated.tool === "student-lookup-card" && !updated.studentName && !updated.studentNo) {
    const matched = normalized.match(/([一-龥]{2,8})(?:的)?(?:个人画像|画像|学生详情|学生信息|详情)/u);
    if (matched?.[1]) {
      updated.studentName = matched[1];
    }
  }

  if (
    (updated.tool === "student-non-candidate-explain-card" ||
      updated.tool === "student-candidate-diagnosis") &&
    !updated.studentName &&
    !updated.studentNo
  ) {
    const patterns = [
      /([一-龥]{2,8})(?:同学|学生)?(?:为什么|为何|为啥).*(?:不是|未).*(?:资助关注|候选)/u,
      /(?:为什么|为何|为啥)([一-龥]{2,8})(?:同学|学生)?.*(?:不是|未).*(?:资助关注|候选)/u,
      /([一-龥]{2,8})(?:同学|学生)?(?:的)?(?:资助认定|未命中原因|为什么未被纳入资助关注|未认定原因)/u,
    ];
    for (const pattern of patterns) {
      const matched = normalized.match(pattern);
      if (matched?.[1]) {
        updated.studentName = matched[1];
        break;
      }
    }
  }

  if (
    updated.tool === "student-candidate-diagnosis" &&
    !updated.studentName &&
    !updated.studentNo &&
    studentNameFromText
  ) {
    updated.studentName = studentNameFromText;
  }

  return updated;
}

function extractFirstJsonObject(text: string) {
  const fencedMatch = text.match(/```json\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }

  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return text.slice(start, end + 1).trim();
  }

  return null;
}

async function detectModelAutoToolIntent(input: {
  text: string;
  pathname?: string | null;
  pageStudentNo?: string | null;
  fallbackStudentNo?: string | null;
  latestRunContext:
    | {
        runId: string;
        runNo: string;
        taskName: string;
        statStatus: string;
        aiStatus: string;
        candidateCount: number;
      }
    | null;
}) {
  let connection: Awaited<ReturnType<typeof resolveLlmConnection>>;
  try {
    connection = await resolveLlmConnection({});
  } catch {
    return null;
  }
  if (!connection.chatEnabled) {
    return null;
  }
  const chatModelId =
    connection.chatModelId?.trim() ||
    connection.selectedModelId?.trim() ||
    connection.reportModelId?.trim();
  if (!chatModelId) {
    return null;
  }

  const openai = createOpenAI({
    baseURL: connection.apiBaseUrl,
    apiKey: connection.apiKey,
    name: "openai-compatible-gateway",
  });

  const prompt = [
    "你是对话意图路由器，只输出 JSON，不生成解释。",
    "先判意图域：business/system/chitchat/out_of_scope，再判具体动作。",
    "仅当问题与工具高度相关时才选工具；不确定时 tool=none 并降低 confidence。",
    "核心规则：",
    "1) 数据区间/截止日期 -> transactions-data-range-card。",
    "2) 月度趋势 -> transactions-monthly-trend-card。",
    "3) 批次状态/进度 -> run-summary-card。",
    "4) 批次结构分布（明确比例/分布/结构）-> run-candidate-structure-card。",
    "5) 下载/导出/csv/docx/报告 -> download-actions-card。",
    "6) 学生详情/画像 -> student-lookup-card。",
    "7) 学号+消费区间 -> student-consumption-range-card。",
    "8) 学号+消费趋势 -> student-trend-chart-card。",
    "9) ‘某学生为什么是/不是贫困生、是不是隐形贫困生’ -> student-candidate-diagnosis。",
    "10) ‘某学院有哪些隐形贫困生/贫困生名单’ -> college-candidate-list，并填写 collegeName。",
    "11) ‘为什么未被纳入资助关注/未命中原因’ -> student-non-candidate-explain-card。",
    "12) 辅导员统计问题走 counselor-*。",
    "13) 纯闲聊/问候/助手自我介绍可 tool=none，intentDomain=chitchat。",
    "14) 越界或无关问题 tool=none，intentDomain=out_of_scope。",
    "若 tool=none，请将 confidence <= 0.35。",
    "",
    "示例：",
    "- 为什么张三是贫困生 => {\"intentDomain\":\"business\",\"intentAction\":\"student_candidate_diagnosis\",\"tool\":\"student-candidate-diagnosis\",\"studentName\":\"张三\",\"confidence\":0.93}",
    "- 张三是隐形贫困生吗 => {\"intentDomain\":\"business\",\"intentAction\":\"student_candidate_diagnosis\",\"tool\":\"student-candidate-diagnosis\",\"studentName\":\"张三\",\"confidence\":0.92}",
    "- 信息学院有哪些隐形贫困生 => {\"intentDomain\":\"business\",\"intentAction\":\"college_candidate_list\",\"tool\":\"college-candidate-list\",\"collegeName\":\"信息学院\",\"confidence\":0.94}",
    "- 给我下载名单和报告 => {\"intentDomain\":\"business\",\"intentAction\":\"download_actions\",\"tool\":\"download-actions-card\",\"confidence\":0.95}",
    "- 你是谁 => {\"intentDomain\":\"chitchat\",\"intentAction\":\"chitchat\",\"tool\":\"none\",\"confidence\":0.2}",
    "- 原始数据区间到哪一天 => {\"intentDomain\":\"business\",\"intentAction\":\"transactions_data_range\",\"tool\":\"transactions-data-range-card\",\"confidence\":0.95}",
    "",
    `用户问题：${input.text}`,
    `当前页面：${input.pathname ?? ""}`,
    `页面学号：${input.pageStudentNo ?? ""}`,
    `最近学号：${input.fallbackStudentNo ?? ""}`,
    `当前批次上下文：${JSON.stringify(input.latestRunContext ?? {})}`,
  ].join("\n");

  let decision: z.infer<typeof modelIntentSchema> | null = null;

  try {
    const result = await generateObject({
      model: openai.chat(chatModelId),
      schema: modelIntentSchema,
      temperature: 0,
      maxRetries: 1,
      prompt,
    });
    decision = result.object ?? null;
  } catch {
    try {
      const fallbackPrompt = [
        prompt,
        "",
        "输出要求：仅输出一个 JSON 对象，不要输出任何解释。",
        `JSON Schema keys: ${JSON.stringify(Object.keys(modelIntentSchema.shape))}`,
        "示例：{\"tool\":\"run-summary-card\",\"confidence\":0.92}",
      ].join("\n");

      const fallback = await generateText({
        model: openai.chat(chatModelId),
        temperature: 0,
        maxRetries: 1,
        prompt: fallbackPrompt,
      });

      const rawJson = extractFirstJsonObject(fallback.text);
      if (rawJson) {
        try {
          const parsed = modelIntentSchema.safeParse(JSON.parse(rawJson));
          if (parsed.success) {
            decision = parsed.data;
          }
        } catch {
          decision = null;
        }
      }
    } catch {
      return null;
    }
  }

  if (!decision) {
    const canForceStudentIntent = STUDENT_SECOND_PASS_TRIGGER_PATTERN.test(input.text);
    if (!canForceStudentIntent) {
      return null;
    }

    const forcedStudentSchema = z.object({
      tool: z.enum([
        "student-consumption-range-card",
        "student-trend-chart-card",
        "student-non-candidate-explain-card",
        "student-lookup-card",
        "student-candidate-diagnosis",
      ]),
      confidence: z.number().min(0).max(1).default(0.8),
      studentNo: z.string().trim().min(1).nullable().optional(),
      studentName: z.string().trim().min(1).nullable().optional(),
      rangeType: z.enum(["last30d", "month", "year"]).nullable().optional(),
      year: z.number().int().min(2000).max(2100).nullable().optional(),
      month: z.number().int().min(1).max(12).nullable().optional(),
    });

    const forcedPrompt = [
      "你是学生查询意图强制路由器，只能返回以下工具之一：",
      "student-consumption-range-card / student-trend-chart-card / student-non-candidate-explain-card / student-lookup-card / student-candidate-diagnosis",
      "规则：",
      "1) 学号+消费区间 => student-consumption-range-card",
      "2) 学号+趋势 => student-trend-chart-card",
      "3) 问‘为什么未被纳入资助关注/未命中原因’ => student-non-candidate-explain-card",
      "4) 问‘是不是贫困生/为什么是或不是贫困生/隐形贫困生吗’ => student-candidate-diagnosis",
      "5) 缺学生身份 => student-lookup-card",
      "",
      `用户问题：${input.text}`,
    ].join("\n");

    try {
      const forced = await generateObject({
        model: openai.chat(chatModelId),
        schema: forcedStudentSchema,
        temperature: 0,
        maxRetries: 1,
        prompt: forcedPrompt,
      });

      if (forced.object) {
        decision = {
          tool: forced.object.tool,
          confidence: forced.object.confidence,
          intentDomain: "business",
          intentAction: null,
          studentNo: forced.object.studentNo ?? null,
          studentName: forced.object.studentName ?? null,
          collegeName: null,
          grade: null,
          page: null,
          rangeType: forced.object.rangeType ?? null,
          year: forced.object.year ?? null,
          month: forced.object.month ?? null,
        };
      }
    } catch {
      return null;
    }

    if (!decision) {
      return null;
    }
  }

  const needsStudentRefine =
    decision.tool === "none" && STUDENT_SECOND_PASS_TRIGGER_PATTERN.test(input.text);

  if (needsStudentRefine) {
    const studentRefineSchema = z.object({
      tool: z.enum([
        "student-consumption-range-card",
        "student-trend-chart-card",
        "student-non-candidate-explain-card",
        "student-lookup-card",
        "student-candidate-diagnosis",
      ]),
      confidence: z.number().min(0).max(1).default(0.8),
      studentNo: z.string().trim().min(1).nullable().optional(),
      studentName: z.string().trim().min(1).nullable().optional(),
      rangeType: z.enum(["last30d", "month", "year"]).nullable().optional(),
      year: z.number().int().min(2000).max(2100).nullable().optional(),
      month: z.number().int().min(1).max(12).nullable().optional(),
    });
    const refinePrompt = [
      "你是二次路由器，必须在学生相关工具里选择最合适的一个。",
      "可选 tool：student-consumption-range-card, student-trend-chart-card, student-non-candidate-explain-card, student-lookup-card, student-candidate-diagnosis",
      "规则：",
      "1) 明确学号 + 消费区间（过去30天/本月/今年）=> student-consumption-range-card",
      "2) 明确学号 + 趋势 => student-trend-chart-card",
      "3) 问‘为什么未被纳入资助关注/未命中原因’ => student-non-candidate-explain-card",
      "4) 问‘是不是贫困生/为什么是或不是贫困生/隐形贫困生吗’ => student-candidate-diagnosis",
      "5) 未给学号/姓名但要看学生消费、趋势或判定 => student-lookup-card（用于二次确认）",
      "6) 这是学生相关二次路由，不允许输出 none",
      "",
      `用户问题：${input.text}`,
    ].join("\n");

    try {
      const refined = await generateObject({
        model: openai.chat(chatModelId),
        schema: studentRefineSchema,
        temperature: 0,
        maxRetries: 1,
        prompt: refinePrompt,
      });
      if (refined.object?.tool) {
        decision = {
          ...decision,
          ...refined.object,
        };
      }
    } catch {
      // ignore refine failure and keep original decision
    }
  }

  const patchedDecision = fillIntentFieldsFromText(decision, input.text);
  const intent = mapModelIntentToAutoIntent(patchedDecision);
  const intentDomain = inferIntentDomain(patchedDecision, input.text);
  const intentAction = inferIntentAction(patchedDecision, input.text);
  return {
    intent,
    confidence: patchedDecision.confidence,
    tool: patchedDecision.tool,
    intentDomain,
    intentAction,
  };
}

function buildClarifySuggestions(question: string) {
  const normalized = question.trim();
  if (COLLEGE_CANDIDATE_LIST_PATTERN.test(normalized)) {
    return [
      "查看信息学院有哪些隐形贫困生",
      "查看管理学院有哪些隐形贫困生",
      "给我最新批次名单下载入口",
    ];
  }
  if (STUDENT_CANDIDATE_DIAGNOSIS_PATTERN.test(normalized)) {
    return [
      "为什么学号 20250001 是贫困生",
      "学号 20250001 是隐形贫困生吗",
      "查询某同学的学生详情",
    ];
  }
  return [
    "查询某同学的学生详情",
    "查看信息学院有哪些隐形贫困生",
    "查看最新批次状态",
  ];
}

function buildClarifyText(input: {
  intentDomain: IntentDomain;
  intentAction: IntentAction;
  confidence: number;
  question: string;
}) {
  if (input.intentDomain === "chitchat") {
    return "我是精准资助服务系统的智能助手，可帮助你查询学生、批次和资助认定名单。";
  }

  if (input.intentDomain === "system") {
    return "你可以直接提问：`我是谁`，我会返回当前账号身份与角色信息。";
  }

  const suggestions = buildClarifySuggestions(input.question);
  return [
    "我先确认一下你的意图，避免返回不相干结果。",
    `当前识别：\`${input.intentAction}\`（置信度 ${(input.confidence * 100).toFixed(0)}%）。`,
    "",
    "你可以这样问：",
    ...suggestions.slice(0, 3).map((item) => `- ${item}`),
  ].join("\n");
}

function formatStudentCandidateDiagnosisMarkdown(output: Awaited<
  ReturnType<typeof buildStudentCandidateDiagnosis>
>) {
  if (!output) {
    return "当前无法获取学生判定数据，请稍后重试。";
  }

  if (output.status === "not_found") {
    return [
      "未匹配到目标学生。",
      "",
      "可尝试：",
      ...output.suggestions.slice(0, 3).map((item) => `- ${item}`),
    ].join("\n");
  }

  if (output.status === "ambiguous") {
    return [
      `查询到同名学生 ${output.totalMatches} 人，请先确认学号：`,
      "",
      ...output.candidates
        .slice(0, 6)
        .map(
          (item) =>
            `- ${item.name}（${item.studentNo}，${item.collegeName} ${item.grade} ${item.className}）`
        ),
      "",
      "确认后可继续问：",
      `- 为什么学号 ${output.candidates[0]?.studentNo ?? "20250001"} 是贫困生`,
    ].join("\n");
  }

  const lines: string[] = [];
  lines.push(`## 结论`);
  lines.push(
    `${output.student.name}（${output.student.studentNo}）${output.conclusion === "是" ? "是" : "不是"}隐形贫困生（按最新 SUCCESS 批次候选口径）。`
  );
  lines.push("");
  lines.push("## 判定依据");
  lines.push(`- 批次：#${output.run.runNo} · ${output.run.taskName}`);
  lines.push(`- 统计区间：${output.run.startDate} ~ ${output.run.endDate}（${output.run.dayCount} 天）`);
  lines.push(`- 规则结论：${output.explanation.summary}`);
  for (const item of output.explanation.highlights.slice(0, 3)) {
    lines.push(`- ${item}`);
  }
  lines.push("");
  lines.push("## 关键指标");
  lines.push(`- 日均消费金额：${output.metrics.avgDailyAmount.toFixed(2)} 元`);
  lines.push(`- 月均消费笔数：${output.metrics.avgMonthlyTxnCount.toFixed(2)} 笔`);
  lines.push(`- 区间总金额：${output.metrics.totalAmount.toFixed(2)} 元`);
  lines.push(`- 区间总笔数：${output.metrics.totalTxnCount} 笔`);
  lines.push("");
  lines.push("## 下一步");
  lines.push(`- 查看学号 ${output.student.studentNo} 过去30天消费情况`);
  lines.push(`- 查看学号 ${output.student.studentNo} 的学生详情`);
  return lines.join("\n");
}

function formatCollegeCandidateListMarkdown(output: Awaited<
  ReturnType<typeof buildCollegeCandidateList>
>) {
  if (!output) {
    return "当前无法获取学院名单数据，请稍后重试。";
  }

  if (output.status === "not_found") {
    return [
      "## 学院隐形贫困生名单",
      "",
      `未找到学院“${output.query || "（未提供）"}”在最新批次的隐形贫困生名单。`,
      "",
      "可尝试：",
      ...output.suggestions.slice(0, 3).map((item) => `- ${item.prompt}`),
    ].join("\n");
  }

  const lines: string[] = [];
  lines.push("## 学院隐形贫困生名单");
  lines.push(
    `批次 #${output.run.runNo} · ${output.run.taskName} · 学院：${output.resolvedCollege}`
  );
  lines.push("");
  lines.push(`- 候选人数：${output.summary.candidateCount}`);
  lines.push(`- 学院总人数：${output.summary.totalStudents}`);
  lines.push(`- 候选占比：${output.summary.candidateRatio.toFixed(2)}%`);
  lines.push(`- 当前页：${output.page}/${output.totalPages}（每页 ${output.pageSize} 人）`);
  lines.push("");
  lines.push("| 学号 | 姓名 | 年级 | 班级 | 日均金额(元) | 月均笔数 |");
  lines.push("| --- | --- | --- | --- | ---: | ---: |");
  for (const item of output.items) {
    lines.push(
      `| ${item.studentNo} | ${item.name} | ${item.grade} | ${item.className} | ${item.avgDailyAmount.toFixed(2)} | ${item.avgMonthlyTxnCount.toFixed(2)} |`
    );
  }
  if (output.nextPagePrompt) {
    lines.push("");
    lines.push("## 下一步");
    lines.push(`- ${output.nextPagePrompt}`);
  }
  return lines.join("\n");
}

export async function POST(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    const scope = resolveViewerAccessScope(viewer);

    const payload = requestSchema.parse(await request.json().catch(() => ({})));
    const modelConfig = await readModelConfigPublicView();
    if (modelConfig.chatEnabled === false) {
      return fail("智能助手已关闭，请联系管理员开启。", 403);
    }

    const requestedContextRunId = parseRunId(payload.pageContext?.runId);
    const scopedRequestedRunAccess = scope.isCollegeRestricted
      ? await resolveScopedRunAccess({
          scope,
          requestedRunId: requestedContextRunId,
        })
      : null;
    const contextualRunId = scope.isCollegeRestricted
      ? scopedRequestedRunAccess?.visibleRunId ??
        (
          await resolveScopedRunAccess({
            scope,
          })
        ).visibleRunId
      : requestedContextRunId ?? (await resolveContextRunId(payload.pageContext?.runId));
    const scopedCollegeCodes = scope.isCollegeRestricted ? scope.collegeCodes : null;
    const latestRunSummary =
      scope.isCollegeRestricted && !contextualRunId
        ? null
        : await buildRunSummaryCard(contextualRunId, {
            collegeCodes: scopedCollegeCodes,
          });

    const validatedMessages = await safeValidateUIMessages<UIMessage>({
      messages: payload.messages,
    });
    const normalizedUiMessages: UIMessage[] = validatedMessages.success
      ? validatedMessages.data.filter(
          (message): message is UIMessage =>
            message.role === "user" || message.role === "assistant"
        )
      : normalizeRawUiMessages(payload.messages);

    const latestUserMessage =
      normalizedUiMessages.length > 0
        ? [...normalizedUiMessages].reverse().find((item) => item.role === "user")
        : undefined;
    const latestUserText = latestUserMessage
      ? pickMessageText(latestUserMessage.parts ?? [])
      : "";

    if (isSubmitTrigger(payload.trigger) && latestUserMessage && latestUserText) {
      await appendUserChatMessage({
        userId: viewer.userId,
        uiMessageId: latestUserMessage.id,
        text: latestUserText,
        parts: latestUserMessage.parts as unknown[],
        expectedSessionId: payload.sessionId,
      });
    }

    if (normalizedUiMessages.length === 0) {
      return fail("请先输入消息。", 400);
    }

    const persistAssistantMessage = async (params: {
      responseMessage: UIMessage;
      isAborted: boolean;
    }) => {
      if (params.isAborted) {
        return;
      }

      await appendAssistantChatMessage({
        userId: viewer.userId,
        message: params.responseMessage,
        expectedSessionId: payload.sessionId,
      });
    };

    const renderTextResponse = (text: string) => {
      const stream = createUIMessageStream<UIMessage>({
        originalMessages: normalizedUiMessages,
        execute: ({ writer }) => {
          const textId = `text-${Date.now().toString(36)}`;
          writer.write({ type: "text-start", id: textId });
          writer.write({ type: "text-delta", id: textId, delta: text });
          writer.write({ type: "text-end", id: textId });
          writer.write({ type: "finish", finishReason: "stop" });
        },
        onFinish: persistAssistantMessage,
      });
      return createUIMessageStreamResponse({ stream });
    };

    if (scope.isCollegeRestricted && isEmptyCollegeScope(scope)) {
      return renderTextResponse(
        "当前账号尚未绑定学院范围。请先在用户管理中配置学院后，再查询本学院学生与最新批次资助认定信息。"
      );
    }

    if (scope.isCollegeRestricted && !contextualRunId) {
      return renderTextResponse(
        "当前暂无可访问的最新成功批次（SUCCESS）。请等待批次执行完成后，再查询本学院资助认定信息。"
      );
    }

    const recentStudentNoFromMessages = extractRecentStudentNo(normalizedUiMessages);

    let autoIntent: AutoToolIntent | null = null;
    const autoIntentSource = "model" as const;
    let autoIntentNote = "auto-model-not-attempted";
    let intentDomain: IntentDomain = "out_of_scope";
    let intentAction: IntentAction = "clarify";
    let intentConfidence = 0;
    let toolRejectedReason: string | null = null;
    const collegeAdminAllowedAutoIntentKinds = new Set<AutoToolIntent["kind"]>([
      "run-summary-card",
      "run-candidate-structure-card",
      "download-actions-card",
      "viewer-profile-card",
      "student-trend-chart-card",
      "student-lookup-card",
      "student-non-candidate-explain-card",
      "student-consumption-range-card",
      "student-candidate-diagnosis",
      "college-candidate-list",
    ]);

    const shouldTryModelIntent = latestUserText.trim().length > 0;
    if (shouldTryModelIntent) {
      try {
        const modelAutoIntent = await detectModelAutoToolIntent({
          text: latestUserText,
          pathname: payload.pageContext?.pathname,
          pageStudentNo: payload.pageContext?.studentNo,
          fallbackStudentNo: recentStudentNoFromMessages,
          latestRunContext: latestRunSummary
            ? {
                runId: latestRunSummary.runId,
                runNo: latestRunSummary.runNo,
                taskName: latestRunSummary.taskName,
                statStatus: latestRunSummary.statStatus,
                aiStatus: latestRunSummary.aiStatus,
                candidateCount: latestRunSummary.candidateCount,
              }
            : null,
        });
        const requiresStudentConsumptionRetry =
          (!modelAutoIntent || modelAutoIntent.tool === "none") &&
          STUDENT_SECOND_PASS_TRIGGER_PATTERN.test(latestUserText);

        const secondPassIntent = requiresStudentConsumptionRetry
          ? await detectModelAutoToolIntent({
              text: `请按学生消费场景二次判定：${latestUserText}`,
              pathname: payload.pageContext?.pathname,
              pageStudentNo: payload.pageContext?.studentNo,
              fallbackStudentNo: recentStudentNoFromMessages,
              latestRunContext: latestRunSummary
                ? {
                    runId: latestRunSummary.runId,
                    runNo: latestRunSummary.runNo,
                    taskName: latestRunSummary.taskName,
                    statStatus: latestRunSummary.statStatus,
                    aiStatus: latestRunSummary.aiStatus,
                    candidateCount: latestRunSummary.candidateCount,
                  }
                : null,
            })
          : null;

        const resolvedModelIntent = secondPassIntent?.tool === "none" ? modelAutoIntent : secondPassIntent ?? modelAutoIntent;

        if (!resolvedModelIntent) {
          autoIntent = null;
          autoIntentNote = "auto-model-unavailable";
          intentDomain = "out_of_scope";
          intentAction = "clarify";
          intentConfidence = 0;
        } else if (resolvedModelIntent.tool === "none") {
          autoIntent = null;
          autoIntentNote = "auto-model-none";
          intentDomain = resolvedModelIntent.intentDomain;
          intentAction = resolvedModelIntent.intentAction;
          intentConfidence = resolvedModelIntent.confidence ?? 0;
        } else if (resolvedModelIntent.intent) {
          autoIntent = resolvedModelIntent.intent;
          autoIntentNote = "auto-model-hit";
          intentDomain = resolvedModelIntent.intentDomain;
          intentAction = resolvedModelIntent.intentAction;
          intentConfidence = resolvedModelIntent.confidence ?? 0;
        } else {
          autoIntent = null;
          autoIntentNote = "auto-model-low-confidence";
          intentDomain = resolvedModelIntent.intentDomain;
          intentAction = resolvedModelIntent.intentAction;
          intentConfidence = resolvedModelIntent.confidence ?? 0;
        }
      } catch {
        autoIntent = null;
        autoIntentNote = "auto-model-failed-no-rule";
        intentDomain = "out_of_scope";
        intentAction = "clarify";
        intentConfidence = 0;
      }
    }

    if (!autoIntent && shouldTryModelIntent) {
      const fallbackDecision = fillIntentFieldsFromText(
        {
          tool: "none",
          confidence: 0,
          intentDomain: null,
          intentAction: null,
          studentNo: null,
          studentName: null,
          collegeName: null,
          grade: null,
          page: null,
          rangeType: null,
          year: null,
          month: null,
        },
        latestUserText
      );
      const fallbackIntent = mapModelIntentToAutoIntent(fallbackDecision);
      if (fallbackIntent) {
        autoIntent = fallbackIntent;
        autoIntentNote = "auto-heuristic-hit";
        intentDomain = inferIntentDomain(fallbackDecision, latestUserText);
        intentAction = inferIntentAction(fallbackDecision, latestUserText);
        intentConfidence = Math.max(intentConfidence, fallbackDecision.confidence ?? 0.82);
      }
    }

    if (autoIntent) {
      const relevance = validateIntentRelevance({
        intent: autoIntent,
        text: latestUserText,
      });
      if (!relevance.ok) {
        toolRejectedReason = relevance.reason ?? "entity_mismatch";
        autoIntent = null;
        autoIntentNote = "auto-model-tool-rejected-by-relevance";
      }
    }

    if (
      scope.isCollegeRestricted &&
      autoIntent &&
      !collegeAdminAllowedAutoIntentKinds.has(autoIntent.kind)
    ) {
      autoIntent = null;
      autoIntentNote = "auto-model-tool-not-allowed-by-role";
      toolRejectedReason = "role_not_allowed";
    }

    const shouldClarifyByGate =
      shouldTryModelIntent &&
      !autoIntent &&
      (intentDomain !== "business" ||
        intentConfidence < INTENT_MIN_CONFIDENCE ||
        Boolean(toolRejectedReason) ||
        autoIntentNote !== "auto-model-unavailable");

    if (shouldClarifyByGate) {
      return renderTextResponse(
        buildClarifyText({
          intentDomain,
          intentAction,
          confidence: intentConfidence,
          question: latestUserText,
        })
      );
    }

    if (autoIntent) {
      const autoStartedAt = Date.now();
      const writeAutoAuditLog = async (toolName: string | null, note?: string) => {
        await writeAuditLog({
          userId: viewer.userId,
          action: "QUERY",
          resourceType: "chat_stream",
          requestPayload: {
            trigger: payload.trigger ?? null,
            pathname: payload.pageContext?.pathname ?? null,
            runId: contextualRunId?.toString() ?? null,
            modelId: null,
            toolNames: toolName ? [toolName] : [],
            autoToolRouting: true,
            autoIntentSource,
            autoIntentKind: autoIntent.kind,
            intentDomain,
            intentAction,
            intentConfidence,
            toolRejectedReason,
            note: note ?? autoIntentNote,
            durationMs: Date.now() - autoStartedAt,
            messagePreview: latestUserText.slice(0, 120),
          },
          request,
        });
      };

      const renderPlainTextResponse = async (text: string) => {
        await writeAutoAuditLog(null, "auto-tool-miss");
        return renderTextResponse(text);
      };

      let toolName: AutoToolName;
      let toolInput: Record<string, unknown>;
      let toolOutput: unknown;

      if (autoIntent.kind === "run-summary-card") {
        toolName = "run-summary-card";
        toolInput = { runId: contextualRunId?.toString() ?? null };
        toolOutput = await buildRunSummaryCard(contextualRunId, {
          collegeCodes: scopedCollegeCodes,
        });
      } else if (autoIntent.kind === "run-candidate-structure-card") {
        toolName = "run-candidate-structure-card";
        toolInput = { runId: contextualRunId?.toString() ?? null };
        toolOutput = await buildRunCandidateStructureCard(contextualRunId, {
          collegeCodes: scopedCollegeCodes,
        });
      } else if (autoIntent.kind === "counselor-overview-card") {
        toolName = "counselor-overview-card";
        toolInput = {};
        toolOutput = await buildCounselorOverviewCard();
      } else if (autoIntent.kind === "counselor-class-load-top-card") {
        toolName = "counselor-class-load-top-card";
        toolInput = { topN: 10 };
        toolOutput = await buildCounselorClassLoadTopCard(10);
      } else if (autoIntent.kind === "counselor-student-load-top-card") {
        toolName = "counselor-student-load-top-card";
        toolInput = { topN: 10 };
        toolOutput = await buildCounselorStudentLoadTopCard(10);
      } else if (autoIntent.kind === "counselor-college-distribution-card") {
        toolName = "counselor-college-distribution-card";
        toolInput = { topN: 12 };
        toolOutput = await buildCounselorCollegeDistributionCard(12);
      } else if (autoIntent.kind === "transactions-monthly-trend-card") {
        toolName = "transactions-monthly-trend-card";
        toolInput = {};
        toolOutput = await buildTransactionsMonthlyTrendCard();
      } else if (autoIntent.kind === "transactions-data-range-card") {
        toolName = "transactions-data-range-card";
        toolInput = {};
        toolOutput = await buildTransactionsDataRangeCard();
      } else if (autoIntent.kind === "download-actions-card") {
        toolName = "download-actions-card";
        toolInput = { runId: contextualRunId?.toString() ?? null };
        toolOutput = await buildDownloadActionsCard(contextualRunId, {
          collegeCodes: scopedCollegeCodes,
        });
      } else if (autoIntent.kind === "viewer-profile-card") {
        toolName = "viewer-profile-card";
        toolInput = {};
        toolOutput = await buildViewerProfileCard({
          userId: viewer.userId,
          name: viewer.name,
          loginType: viewer.loginType,
          stableId: viewer.stableId,
          departmentCode: viewer.departmentCode,
          departmentName: viewer.departmentName,
          identityType: viewer.identityType,
          identityName: viewer.identityName,
          email: viewer.email,
          roleCodes: viewer.roleCodes,
          roleNames: viewer.roleNames,
          pathname: payload.pageContext?.pathname ?? null,
          runId: payload.pageContext?.runId ?? null,
          studentNo: payload.pageContext?.studentNo ?? null,
        });
      } else if (autoIntent.kind === "student-trend-chart-card") {
        const studentNo = autoIntent.studentNo?.trim();
        if (!studentNo) {
          toolName = "student-lookup-card";
          toolInput = {
            requireSelection: true,
            sourceIntent: "student-trend-chart-card",
            studentName: autoIntent.studentName?.trim() || null,
          };
          toolOutput = await buildStudentLookupCard({
            studentName: autoIntent.studentName?.trim() || undefined,
            scenario: "trend",
            collegeCodes: scopedCollegeCodes,
            hideCounselor: scope.isCollegeRestricted,
          });
        } else {
          toolName = "student-trend-chart-card";
          toolInput = {
            runId: contextualRunId?.toString() ?? null,
            studentNo,
          };
          toolOutput = await buildStudentTrendChartCard({
            runId: contextualRunId,
            studentNo,
            collegeCodes: scopedCollegeCodes,
          });
        }
      } else if (autoIntent.kind === "students-overview-card") {
        toolName = "students-overview-card";
        toolInput = {};
        toolOutput = await buildStudentsOverviewCard();
      } else if (autoIntent.kind === "students-college-distribution-card") {
        toolName = "students-college-distribution-card";
        toolInput = { topN: 12 };
        toolOutput = await buildStudentsCollegeDistributionCard(12);
      } else if (autoIntent.kind === "students-college-query-card") {
        toolName = "students-college-query-card";
        toolInput = { collegeName: autoIntent.collegeName };
        toolOutput = await buildStudentsCollegeQueryCard(autoIntent.collegeName);
      } else if (autoIntent.kind === "students-grade-distribution-card") {
        toolName = "students-grade-distribution-card";
        toolInput = { topN: 10 };
        toolOutput = await buildStudentsGradeDistributionCard(10);
      } else if (autoIntent.kind === "students-grade-query-card") {
        toolName = "students-grade-query-card";
        toolInput = { grade: autoIntent.grade };
        toolOutput = await buildStudentsGradeQueryCard(autoIntent.grade);
      } else if (autoIntent.kind === "student-non-candidate-explain-card") {
        const normalizedStudentNo = autoIntent.studentNo?.trim() || null;
        const normalizedStudentName = autoIntent.studentName?.trim() || null;
        toolName = "student-non-candidate-explain-card";
        toolInput = {
          runId: contextualRunId?.toString() ?? null,
          studentNo: normalizedStudentNo,
          studentName: normalizedStudentName,
        };
        toolOutput = await buildStudentNonCandidateExplainCard({
          runId: contextualRunId,
          studentNo: normalizedStudentNo,
          studentName: normalizedStudentName,
          collegeCodes: scopedCollegeCodes,
        });
      } else if (autoIntent.kind === "student-candidate-diagnosis") {
        const normalizedStudentNo = autoIntent.studentNo?.trim() || null;
        const normalizedStudentName = autoIntent.studentName?.trim() || null;
        const diagnosisOutput = await buildStudentCandidateDiagnosis({
          runId: contextualRunId,
          studentNo: normalizedStudentNo,
          studentName: normalizedStudentName,
          collegeCodes: scopedCollegeCodes,
        });
        const markdown = formatStudentCandidateDiagnosisMarkdown(diagnosisOutput);

        await writeAutoAuditLog(null, "auto-intent-md-student-candidate-diagnosis");
        return renderTextResponse(markdown);
      } else if (autoIntent.kind === "college-candidate-list") {
        const listOutput = await buildCollegeCandidateList({
          runId: contextualRunId,
          collegeName: autoIntent.collegeName,
          page: autoIntent.page,
          pageSize: 20,
          collegeCodes: scopedCollegeCodes,
        });
        const markdown = formatCollegeCandidateListMarkdown(listOutput);

        await writeAutoAuditLog(null, "auto-intent-md-college-candidate-list");
        return renderTextResponse(markdown);
      } else if (autoIntent.kind === "student-lookup-card") {
        const normalizedStudentNo = autoIntent.studentNo?.trim() || null;
        const normalizedStudentName = autoIntent.studentName?.trim() || null;
        const isMissingIdentity = !normalizedStudentNo && !normalizedStudentName;
        const isConsumptionIntent =
          isMissingIdentity && /过去30天|近30天|本月|今年|消费/u.test(latestUserText);
        const isTrendIntent = isMissingIdentity && /趋势|趋势图|曲线/u.test(latestUserText);

        toolName = "student-lookup-card";
        toolInput = isConsumptionIntent
          ? {
              sourceIntent: "student-consumption-range-card",
              studentNo: null,
              studentName: null,
            }
          : isTrendIntent
            ? {
                sourceIntent: "student-trend-chart-card",
                studentNo: null,
                studentName: null,
              }
            : {
                studentNo: normalizedStudentNo,
                studentName: normalizedStudentName,
              };
        toolOutput = await buildStudentLookupCard({
          studentNo: normalizedStudentNo ?? undefined,
          studentName: normalizedStudentName ?? undefined,
          scenario: isConsumptionIntent ? "consumption" : isTrendIntent ? "trend" : "profile",
          collegeCodes: scopedCollegeCodes,
          hideCounselor: scope.isCollegeRestricted,
        });
      } else {
        const studentNo = autoIntent.studentNo?.trim();
        if (!studentNo) {
          toolName = "student-lookup-card";
          toolInput = {
            requireSelection: true,
            sourceIntent: "student-consumption-range-card",
            rangeType: autoIntent.rangeType,
            year: autoIntent.year,
            month: autoIntent.month,
            studentName: autoIntent.studentName?.trim() || null,
          };
          toolOutput = await buildStudentLookupCard({
            studentName: autoIntent.studentName?.trim() || undefined,
            scenario: "consumption",
            rangeType: autoIntent.rangeType,
            year: autoIntent.year,
            month: autoIntent.month,
            collegeCodes: scopedCollegeCodes,
            hideCounselor: scope.isCollegeRestricted,
          });
        } else {
          toolName = "student-consumption-range-card";
          toolInput = {
            studentNo,
            rangeType: autoIntent.rangeType,
            year: autoIntent.year,
            month: autoIntent.month,
          };
          toolOutput = await buildStudentConsumptionRangeCard({
            studentNo,
            rangeType: autoIntent.rangeType,
            year: autoIntent.year,
            month: autoIntent.month,
            collegeCodes: scopedCollegeCodes,
          });
        }
      }

      if (!toolOutput) {
        return renderPlainTextResponse("当前没有可展示的数据卡片，请先确认批次或学号是否有效。");
      }

      await writeAutoAuditLog(toolName, "auto-tool-hit");
      const stream = createUIMessageStream<UIMessage>({
        originalMessages: normalizedUiMessages,
        execute: ({ writer }) => {
          const toolCallId = `auto-tool-${Date.now().toString(36)}`;
          writer.write({
            type: "tool-input-available",
            toolCallId,
            toolName,
            input: toolInput,
          });
          writer.write({
            type: "tool-output-available",
            toolCallId,
            output: toolOutput,
          });
          writer.write({ type: "finish", finishReason: "tool-calls" });
        },
        onFinish: persistAssistantMessage,
      });
      return createUIMessageStreamResponse({ stream });
    }

    if (scope.isCollegeRestricted) {
      return renderTextResponse(
        "学院管理员当前支持：本学院学生查询、学生是否为隐形贫困生判定、以及最新成功批次的本学院候选名单。请提供学号/姓名，或直接提问“查看某学院有哪些隐形贫困生”。"
      );
    }

    const connection = await resolveLlmConnection({});
    const chatModelId =
      connection.chatModelId?.trim() ||
      connection.selectedModelId?.trim() ||
      connection.reportModelId?.trim();
    if (!chatModelId) {
      return fail("请先在模型配置中选择聊天模型。", 400);
    }

    const systemPrompt = formatChatSystemPrompt({
      template: connection.chatPrompt,
      pageContext: payload.pageContext ?? {},
      latestRunContext: latestRunSummary
        ? {
            runId: latestRunSummary.runId,
            runNo: latestRunSummary.runNo,
            taskName: latestRunSummary.taskName,
            statStatus: latestRunSummary.statStatus,
            aiStatus: latestRunSummary.aiStatus,
            candidateCount: latestRunSummary.candidateCount,
          }
        : null,
      viewerContext: {
        userId: viewer.userId,
        name: viewer.name,
        loginType: viewer.loginType,
        stableId: viewer.stableId,
        departmentCode: viewer.departmentCode,
        departmentName: viewer.departmentName,
        identityType: viewer.identityType,
        identityName: viewer.identityName,
        email: viewer.email,
        roleCodes: viewer.roleCodes,
        roleNames: viewer.roleNames,
      },
    });

    const modelMessages = toTextOnlyModelMessages(normalizedUiMessages);

    if (modelMessages.length === 0) {
      return fail("消息格式无效，请重新输入后重试。", 400);
    }

    const openai = createOpenAI({
      baseURL: connection.apiBaseUrl,
      apiKey: connection.apiKey,
      name: "openai-compatible-gateway",
    });

    const startedAt = Date.now();
    const requiresToolForCurrentQuestion =
      latestUserText.trim().length > 0 &&
      /批次|运行|执行|下载|导出|名单|报告|学生|学号|学院|年级|消费|趋势|区间|截止|辅导员|带班|班级|资助关注|候选|认定|未命中|贫困生|隐形贫困/u.test(
        latestUserText
      );

    const result = streamText({
      model: openai.chat(chatModelId),
      system: systemPrompt,
      messages: modelMessages,
      temperature: 0.2,
      stopWhen: stepCountIs(4),
      toolChoice: requiresToolForCurrentQuestion ? "required" : "auto",
      tools: {
        "run-summary-card": {
          description: "获取某个执行批次的状态、匹配学生数与耗时摘要卡片。",
          inputSchema: z.object({
            runId: z.string().optional().describe("批次 ID，可选"),
          }),
          execute: async ({ runId }) => {
            const parsed = parseRunId(runId) ?? contextualRunId;
            return buildRunSummaryCard(parsed);
          },
        },
        "run-candidate-structure-card": {
          description: "获取批次命中候选学生在年级和学院维度的分布结构（仅用于比例/分布/结构问题）。",
          inputSchema: z.object({
            runId: z.string().optional().describe("批次 ID，可选"),
          }),
          execute: async ({ runId }) => {
            const parsed = parseRunId(runId) ?? contextualRunId;
            return buildRunCandidateStructureCard(parsed);
          },
        },
        "counselor-overview-card": {
          description: "获取辅导员带班总览（辅导员总数、班级总数、带班关系数、活跃辅导员数）。",
          inputSchema: z.object({}),
          execute: async () => {
            return buildCounselorOverviewCard();
          },
        },
        "counselor-class-load-top-card": {
          description: "获取带学生数最多的辅导员 Top 排名。",
          inputSchema: z.object({
            topN: z.number().int().min(3).max(20).optional().describe("榜单数量，默认 10"),
          }),
          execute: async ({ topN }) => {
            return buildCounselorClassLoadTopCard(topN ?? 10);
          },
        },
        "counselor-student-load-top-card": {
          description: "获取带学生人数最多的辅导员 Top 排名。",
          inputSchema: z.object({
            topN: z.number().int().min(3).max(20).optional().describe("榜单数量，默认 10"),
          }),
          execute: async ({ topN }) => {
            return buildCounselorStudentLoadTopCard(topN ?? 10);
          },
        },
        "counselor-college-distribution-card": {
          description: "获取各学院辅导员覆盖比例分布。",
          inputSchema: z.object({
            topN: z.number().int().min(3).max(20).optional().describe("展示前 N 个学院"),
          }),
          execute: async ({ topN }) => {
            return buildCounselorCollegeDistributionCard(topN ?? 12);
          },
        },
        "transactions-monthly-trend-card": {
          description: "获取全校月度交易笔数和金额趋势（不用于回答数据截止日期）。",
          inputSchema: z.object({}),
          execute: async () => {
            return buildTransactionsMonthlyTrendCard();
          },
        },
        "transactions-data-range-card": {
          description: "获取原始交易数据区间（开始/截止日期）与全量交易汇总。",
          inputSchema: z.object({}),
          execute: async () => {
            return buildTransactionsDataRangeCard();
          },
        },
        "download-actions-card": {
          description: "获取批次候选名单 CSV 与总结 DOCX 的可下载动作卡片（仅用于明确下载/导出请求）。",
          inputSchema: z.object({
            runId: z.string().optional().describe("批次 ID，可选"),
          }),
          execute: async ({ runId }) => {
            const parsed = parseRunId(runId) ?? contextualRunId;
            return buildDownloadActionsCard(parsed);
          },
        },
        "viewer-profile-card": {
          description: "获取当前登录用户身份信息（姓名、邮箱、角色）与页面感知快捷问法。",
          inputSchema: z.object({}),
          execute: async () => {
            return buildViewerProfileCard({
              userId: viewer.userId,
              name: viewer.name,
              loginType: viewer.loginType,
              stableId: viewer.stableId,
              departmentCode: viewer.departmentCode,
              departmentName: viewer.departmentName,
              identityType: viewer.identityType,
              identityName: viewer.identityName,
              email: viewer.email,
              roleCodes: viewer.roleCodes,
              roleNames: viewer.roleNames,
              pathname: payload.pageContext?.pathname ?? null,
              runId: payload.pageContext?.runId ?? null,
              studentNo: payload.pageContext?.studentNo ?? null,
            });
          },
        },
        "student-trend-chart-card": {
          description: "获取学生在任务区间内的每日消费趋势图数据。",
          inputSchema: z.object({
            runId: z.string().optional().describe("批次 ID，可选"),
            studentNo: z.string().min(1).describe("学号"),
          }),
          execute: async ({ runId, studentNo }) => {
            const parsed = parseRunId(runId) ?? contextualRunId;
            return buildStudentTrendChartCard({
              runId: parsed,
              studentNo,
            });
          },
        },
        "students-overview-card": {
          description: "获取学生列表总览卡片，包含学生总数和学院覆盖情况。",
          inputSchema: z.object({}),
          execute: async () => {
            return buildStudentsOverviewCard();
          },
        },
        "students-college-distribution-card": {
          description: "获取学生按学院分布与占比组件。",
          inputSchema: z.object({
            topN: z.number().int().min(3).max(20).optional().describe("展示前 N 个学院"),
          }),
          execute: async ({ topN }) => {
            return buildStudentsCollegeDistributionCard(topN);
          },
        },
        "students-college-query-card": {
          description: "按学院查询学生规模与该学院年级结构。",
          inputSchema: z.object({
            collegeName: z.string().trim().min(1).optional().describe("学院名称，例如 信息学院"),
          }),
          execute: async ({ collegeName }) => {
            return buildStudentsCollegeQueryCard(collegeName);
          },
        },
        "students-grade-distribution-card": {
          description: "获取学生按年级分布与占比组件。",
          inputSchema: z.object({
            topN: z.number().int().min(3).max(20).optional().describe("展示前 N 个年级"),
          }),
          execute: async ({ topN }) => {
            return buildStudentsGradeDistributionCard(topN);
          },
        },
        "students-grade-query-card": {
          description: "按年级查询学生规模与该年级学院分布。",
          inputSchema: z.object({
            grade: z.string().trim().min(1).optional().describe("年级，例如 22 或 2025"),
          }),
          execute: async ({ grade }) => {
            return buildStudentsGradeQueryCard(grade);
          },
        },
        "student-lookup-card": {
          description: "按学号或姓名查询学生详情；同名时返回候选列表用于二次确认。",
          inputSchema: z.object({
            studentNo: z.string().trim().min(1).optional().describe("学号"),
            studentName: z.string().trim().min(1).optional().describe("姓名"),
          }),
          execute: async ({ studentNo, studentName }) => {
            return buildStudentLookupCard({
              studentNo,
              studentName,
            });
          },
        },
        "student-non-candidate-explain-card": {
          description:
            "解释某学生在最新批次中为何未被纳入资助关注（规则条件、周期统计、自然语言结论、消费图表）。",
          inputSchema: z.object({
            runId: z.string().optional().describe("批次 ID，可选"),
            studentNo: z.string().trim().min(1).optional().describe("学号"),
            studentName: z.string().trim().min(1).optional().describe("姓名"),
          }),
          execute: async ({ runId, studentNo, studentName }) => {
            const parsed = parseRunId(runId) ?? contextualRunId;
            return buildStudentNonCandidateExplainCard({
              runId: parsed,
              studentNo,
              studentName,
            });
          },
        },
        "student-consumption-range-card": {
          description: "获取学生在过去30天、本月或某年区间内的消费趋势组件。",
          inputSchema: z.object({
            studentNo: z.string().trim().min(1).describe("学号"),
            rangeType: z.enum(["last30d", "month", "year"]),
            year: z.number().int().min(2000).max(2100).optional(),
            month: z.number().int().min(1).max(12).optional(),
          }),
          execute: async ({ studentNo, rangeType, year, month }) => {
            return buildStudentConsumptionRangeCard({
              studentNo,
              rangeType,
              year,
              month,
            });
          },
        },
      },
      onFinish: async (event) => {
        const inputTokens = event.totalUsage.inputTokens ?? 0;
        const outputTokens = event.totalUsage.outputTokens ?? 0;
        const totalTokens = event.totalUsage.totalTokens ?? inputTokens + outputTokens;
        const usageAvailable =
          typeof event.totalUsage.inputTokens === "number" ||
          typeof event.totalUsage.outputTokens === "number" ||
          typeof event.totalUsage.totalTokens === "number";

        const toolNames = Array.from(
          new Set(
            event.steps.flatMap((step) =>
              step.toolCalls
                .map((call) => {
                  const unknownCall = call as { toolName?: unknown; toolCallId?: unknown };
                  return typeof unknownCall.toolName === "string"
                    ? unknownCall.toolName
                    : typeof unknownCall.toolCallId === "string"
                      ? unknownCall.toolCallId
                      : null;
                })
                .filter((name): name is string => Boolean(name))
            )
          )
        );

        await prisma.llmUsageLog.create({
          data: {
            callType: LlmUsageCallType.CHAT_ASSISTANT,
            triggerSource: LlmUsageTriggerSource.MANUAL,
            modelId: chatModelId,
            inputTokens,
            outputTokens,
            totalTokens,
            usageAvailable,
          },
        });

        await writeAuditLog({
          userId: viewer.userId,
          action: "QUERY",
          resourceType: "chat_stream",
          requestPayload: {
            trigger: payload.trigger ?? null,
            pathname: payload.pageContext?.pathname ?? null,
            runId: contextualRunId?.toString() ?? null,
            modelId: chatModelId,
            toolNames,
            intentDomain,
            intentAction,
            intentConfidence,
            toolRejectedReason,
            durationMs: Date.now() - startedAt,
            messagePreview: latestUserText.slice(0, 120),
          },
          request,
        });
      },
    });

    return result.toUIMessageStreamResponse({
      originalMessages: normalizedUiMessages,
      onFinish: persistAssistantMessage,
      onError: (streamError) => {
        console.error("[chat/stream] stream error:", streamError);
        return summarizeErrorMessage(streamError);
      },
    });
  } catch (error) {
    console.error("[chat/stream] unhandled error:", error);
    return fail(summarizeErrorMessage(error), 500);
  }
}
