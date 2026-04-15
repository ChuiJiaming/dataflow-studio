"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type FileUIPart, type UIMessage } from "ai";
import { createPortal } from "react-dom";
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconLoader2,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import {
  Attachment,
  AttachmentPreview,
  AttachmentRemove,
  Attachments,
} from "@/components/ai-elements/attachments";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import type { PromptInputMessage } from "@/components/ai-elements/prompt-input";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputProvider,
  PromptInputSubmit,
  PromptInputTextarea,
  usePromptInputAttachments,
} from "@/components/ai-elements/prompt-input";
import { useChatDock } from "@/components/chat/chat-dock-provider";
import { ChatToolResult } from "@/components/chat/chat-tool-result";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useDashboardViewer } from "@/components/dashboard-viewer-provider";
import { isCollegeRestrictedRole, resolveEffectiveAppRole } from "@/lib/role-scope";
import { cn } from "@/lib/utils";

type SessionResponse = {
  sessionId: string | null;
  updatedAt: string | null;
  messages: UIMessage[];
  chatEnabled?: boolean;
};

type ResetResponse = {
  reset: true;
  sessionId: string | null;
};

type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error?: {
    message?: string;
  };
};

type PageContext = {
  pathname: string;
  runId?: string;
  studentNo?: string;
};

type SuggestionAction = {
  label: string;
  prompt: string;
  intentKey?: string;
};

function buildPageContext(pathname: string): PageContext {
  const runMatch = pathname.match(/^\/dashboard\/runs\/(\d+)/);
  return {
    pathname,
    runId: runMatch?.[1],
  };
}

function normalizeErrorMessage(raw: string) {
  const normalize = (message: string) => {
    const trimmed = message.trim();
    if (!trimmed) {
      return "助手暂时不可用，请稍后重试。";
    }
    if (/messages must not be empty|请先输入消息/i.test(trimmed)) {
      return "请先输入问题再发送。";
    }
    if (
      /Failed after \d+ attempts|Internal server error|can only concatenate str|unexpected|traceback/i.test(
        trimmed
      )
    ) {
      return "当前请求处理失败，请稍后重试；若持续失败，请检查聊天模型与网关配置。";
    }
    return trimmed;
  };

  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (typeof parsed?.error?.message === "string" && parsed.error.message.trim()) {
      return normalize(parsed.error.message);
    }
  } catch {}
  return normalize(raw);
}

function extractText(parts: UIMessage["parts"]) {
  return parts
    .filter(
      (part): part is { type: "text"; text: string } =>
        part.type === "text" && typeof (part as { text?: unknown }).text === "string"
    )
    .map((part) => part.text)
    .join("\n")
    .trim();
}

function isChatBusy(status: ReturnType<typeof useChat>["status"]) {
  return status === "submitted" || status === "streaming";
}

function uniqueSuggestions(items: SuggestionAction[]) {
  const seen = new Set<string>();
  const seenIntent = new Set<string>();
  const next: SuggestionAction[] = [];
  for (const item of items) {
    const key = normalizePromptText(item.prompt);
    if (!key || seen.has(key)) {
      continue;
    }
    if (item.intentKey && seenIntent.has(item.intentKey)) {
      continue;
    }
    seen.add(key);
    if (item.intentKey) {
      seenIntent.add(item.intentKey);
    }
    next.push(item);
  }
  return next;
}

function normalizePromptText(prompt: string) {
  return prompt
    .trim()
    .toLowerCase()
    .replace(/[\s\r\n\t]+/g, "")
    .replace(/[，。！？、,.!?;；:：'"`~\-—（）()\[\]【】{}]/g, "");
}

function isPromptCoveredByAsked(prompt: string, askedPrompts: Set<string>) {
  const normalizedPrompt = normalizePromptText(prompt);
  if (!normalizedPrompt) {
    return true;
  }

  for (const asked of askedPrompts) {
    if (!asked) {
      continue;
    }
    if (asked === normalizedPrompt) {
      return true;
    }
    if (normalizedPrompt.length >= 4 && asked.includes(normalizedPrompt)) {
      return true;
    }
    if (asked.length >= 4 && normalizedPrompt.includes(asked)) {
      return true;
    }
  }

  return false;
}

function extractPromptIntentKeys(prompt: string) {
  const normalized = normalizePromptText(prompt);
  if (!normalized) {
    return [] as string[];
  }

  const keys = new Set<string>();

  if (
    normalized.includes("学院总数") ||
    normalized.includes("学院数量") ||
    normalized.includes("多少学院")
  ) {
    keys.add("students-college-count");
  }

  if (
    normalized.includes("学院比例") ||
    normalized.includes("学院占比") ||
    normalized.includes("学院分布")
  ) {
    keys.add("students-college-distribution");
  }

  if (
    normalized.includes("学院学生情况") ||
    normalized.includes("查看学院情况") ||
    normalized.includes("查询学院情况") ||
    normalized.includes("学院详情")
  ) {
    keys.add("students-college-query");
  }

  if (
    normalized.includes("学生总数") ||
    normalized.includes("学生数量") ||
    normalized.includes("学员总数") ||
    normalized.includes("学员数量")
  ) {
    keys.add("students-total-count");
  }

  if (
    normalized.includes("年级分布") ||
    normalized.includes("年级占比") ||
    normalized.includes("年级结构") ||
    normalized.includes("年级比例")
  ) {
    keys.add("students-grade-distribution");
  }

  if (
    /(?:20\d{2}|\d{2})级/.test(prompt) ||
    normalized.includes("按年级查询") ||
    normalized.includes("查看年级") ||
    normalized.includes("年级情况")
  ) {
    keys.add("students-grade-query");
  }

  if (
    normalized.includes("辅导员总数") ||
    normalized.includes("辅导员人数") ||
    normalized.includes("班级总数") ||
    normalized.includes("带班总数") ||
    normalized.includes("带班关系")
  ) {
    keys.add("counselor-overview");
  }

  if (
    normalized.includes("带学生数最多") ||
    normalized.includes("带学生数top") ||
    normalized.includes("带班最多") ||
    normalized.includes("带班top") ||
    normalized.includes("班级最多辅导员") ||
    normalized.includes("辅导员带班排名") ||
    normalized.includes("辅导员带学生数排名")
  ) {
    keys.add("counselor-class-load-top");
  }

  if (
    normalized.includes("带学生最多") ||
    normalized.includes("学生人数最多辅导员") ||
    normalized.includes("带学生top") ||
    normalized.includes("辅导员学生排名")
  ) {
    keys.add("counselor-student-load-top");
  }

  if (
    normalized.includes("辅导员比例") ||
    normalized.includes("辅导员学院分布") ||
    normalized.includes("学院辅导员占比")
  ) {
    keys.add("counselor-college-distribution");
  }

  if (
    normalized.includes("原始数据区间") ||
    normalized.includes("数据区间") ||
    normalized.includes("数据截止") ||
    normalized.includes("截止日期")
  ) {
    keys.add("transactions-data-range");
  }

  if (
    normalized.includes("月度交易趋势") ||
    normalized.includes("每月交易趋势") ||
    normalized.includes("月度消费趋势") ||
    normalized.includes("交易活跃度")
  ) {
    keys.add("transactions-monthly-trend");
  }

  if (
    normalized.includes("下载") ||
    normalized.includes("导出") ||
    normalized.includes("名单下载") ||
    normalized.includes("总结报告") ||
    normalized.includes("csv") ||
    normalized.includes("docx")
  ) {
    keys.add("runs-download");
  }

  if (
    normalized.includes("隐形贫困生") ||
    normalized.includes("是贫困生吗") ||
    normalized.includes("为什么是贫困生") ||
    normalized.includes("为什么不是贫困生")
  ) {
    keys.add("student-candidate-diagnosis");
  }

  if (
    normalized.includes("有哪些隐形贫困生") ||
    (normalized.includes("学院") && normalized.includes("贫困生名单")) ||
    (normalized.includes("学院") && normalized.includes("候选名单"))
  ) {
    keys.add("college-candidate-list");
  }

  if (
    normalized.includes("批次状态") ||
    normalized.includes("最新批次") ||
    normalized.includes("批次进度")
  ) {
    keys.add("runs-summary");
  }

  if (
    normalized.includes("匹配结构") ||
    normalized.includes("命中结构") ||
    normalized.includes("候选结构") ||
    normalized.includes("匹配分布")
  ) {
    keys.add("runs-candidate-structure");
  }

  if (
    normalized.includes("查询某同学") ||
    normalized.includes("查询学生详情") ||
    normalized.includes("学生详情") ||
    normalized.includes("学生信息") ||
    normalized.includes("个人画像") ||
    (normalized.includes("学号") &&
      (normalized.includes("详情") || normalized.includes("学生详情") || normalized.includes("基本情况")))
  ) {
    keys.add("student-lookup");
  }

  if (
    normalized.includes("未被纳入资助关注") ||
    normalized.includes("未纳入资助关注") ||
    normalized.includes("为什么未命中") ||
    normalized.includes("未命中原因") ||
    normalized.includes("未认定原因")
  ) {
    keys.add("student-non-candidate");
  }

  if (
    normalized.includes("消费趋势") ||
    normalized.includes("过去30天消费") ||
    normalized.includes("本月消费") ||
    normalized.includes("今年消费")
  ) {
    keys.add("student-consumption");
  }

  if (
    normalized.includes("我是谁") ||
    normalized.includes("我的身份") ||
    normalized.includes("我的角色") ||
    normalized.includes("当前用户")
  ) {
    keys.add("viewer-profile");
  }

  return Array.from(keys);
}

function resolvePrimaryIntentKey(item: SuggestionAction) {
  if (item.intentKey) {
    return item.intentKey;
  }
  const keys = extractPromptIntentKeys(item.prompt);
  return keys[0] ?? null;
}

function buildPageSuggestionActions(input: {
  pathname: string;
  runId?: string;
  studentNo?: string;
  isAdmin: boolean;
  isCollegeRestricted: boolean;
}) {
  const actions: SuggestionAction[] = [];
  const runId = input.runId?.trim() ?? "";
  const studentNo = input.studentNo?.trim() ?? "";

  actions.push({
    label: "我的身份",
    prompt: "我是谁",
    intentKey: "viewer-profile",
  });

  if (input.isCollegeRestricted) {
    if (studentNo) {
      actions.push(
        {
          label: `学号 ${studentNo} 详情`,
          prompt: `查看学号 ${studentNo} 的学生详情`,
          intentKey: "student-lookup",
        },
        {
          label: `学号 ${studentNo} 近30天`,
          prompt: `查看学号 ${studentNo} 过去30天消费情况`,
          intentKey: "student-consumption",
        },
        {
          label: `学号 ${studentNo} 判定`,
          prompt: `学号 ${studentNo} 是隐形贫困生吗`,
          intentKey: "student-candidate-diagnosis",
        }
      );
    } else {
      actions.push(
        {
          label: "学院名单",
          prompt: "查看信息学院有哪些隐形贫困生",
          intentKey: "college-candidate-list",
        },
        {
          label: "查询学生详情",
          prompt: "查询某同学的学生详情",
          intentKey: "student-lookup",
        },
        {
          label: "学生判定",
          prompt: "某同学是隐形贫困生吗",
          intentKey: "student-candidate-diagnosis",
        }
      );
    }
    return actions;
  }

  if (input.pathname.startsWith("/dashboard/students")) {
    actions.push(
      {
        label: "学院名单",
        prompt: "查看信息学院有哪些隐形贫困生",
        intentKey: "college-candidate-list",
      },
      {
        label: "学生判定",
        prompt: "某同学是隐形贫困生吗",
        intentKey: "student-candidate-diagnosis",
      },
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
        intentKey: "student-lookup",
      }
    );
  } else if (input.pathname.startsWith("/dashboard/counselor-classes")) {
    actions.push(
      {
        label: "学院名单",
        prompt: "查看信息学院有哪些隐形贫困生",
        intentKey: "college-candidate-list",
      },
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
        intentKey: "student-lookup",
      },
      {
        label: "学生判定",
        prompt: "某同学是隐形贫困生吗",
        intentKey: "student-candidate-diagnosis",
      }
    );
  } else if (input.pathname.startsWith("/dashboard/card-transactions")) {
    actions.push(
      {
        label: "学院名单",
        prompt: "查看信息学院有哪些隐形贫困生",
        intentKey: "college-candidate-list",
      },
      {
        label: "学生判定",
        prompt: "某同学是隐形贫困生吗",
        intentKey: "student-candidate-diagnosis",
      },
      {
        label: "学号近30天消费",
        prompt: "查看某同学过去30天消费情况",
        intentKey: "student-consumption",
      }
    );
  } else if (runId) {
    actions.push(
      {
        label: "学院名单",
        prompt: "查看信息学院有哪些隐形贫困生",
        intentKey: "college-candidate-list",
      },
      {
        label: "学生判定",
        prompt: "某同学是隐形贫困生吗",
        intentKey: "student-candidate-diagnosis",
      },
      {
        label: "当前批次下载",
        prompt: `给我批次 ${runId} 的下载入口`,
        intentKey: "runs-download",
      }
    );
  } else if (input.pathname.startsWith("/dashboard/runs")) {
    actions.push(
      {
        label: "学院名单",
        prompt: "查看信息学院有哪些隐形贫困生",
        intentKey: "college-candidate-list",
      },
      {
        label: "学生判定",
        prompt: "某同学是隐形贫困生吗",
        intentKey: "student-candidate-diagnosis",
      },
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
        intentKey: "student-lookup",
      }
    );
  } else if (studentNo) {
    actions.push(
      {
        label: `学号 ${studentNo} 详情`,
        prompt: `查看学号 ${studentNo} 的学生详情`,
        intentKey: "student-lookup",
      },
      {
        label: `学号 ${studentNo} 近30天`,
        prompt: `查看学号 ${studentNo} 过去30天消费情况`,
        intentKey: "student-consumption",
      },
      {
        label: `学号 ${studentNo} 判定`,
        prompt: `学号 ${studentNo} 是隐形贫困生吗`,
        intentKey: "student-candidate-diagnosis",
      }
    );
  } else {
    actions.push(
      {
        label: "学院名单",
        prompt: "查看信息学院有哪些隐形贫困生",
        intentKey: "college-candidate-list",
      },
      {
        label: "学生判定",
        prompt: "某同学是隐形贫困生吗",
        intentKey: "student-candidate-diagnosis",
      },
      {
        label: "查询学生详情",
        prompt: "查询某同学的学生详情",
        intentKey: "student-lookup",
      }
    );
  }

  if (input.isAdmin) {
    actions.push({
      label: "你能做什么",
      prompt: "你能做什么",
      intentKey: "assistant-capability",
    });
  }

  return actions;
}

function collectPromptsFromToolOutput(output: unknown) {
  if (!output || typeof output !== "object") {
    return [] as string[];
  }

  const candidateOutput = output as {
    quickPrompts?: Array<{ prompt?: unknown }>;
    switchPrompts?: Array<{ prompt?: unknown }>;
    suggestions?: Array<{ prompt?: unknown } | string>;
  };

  const prompts: string[] = [];
  const appendPrompt = (value: unknown) => {
    if (typeof value !== "string") {
      return;
    }
    const normalized = value.trim();
    if (!normalized) {
      return;
    }
    prompts.push(normalized);
  };

  if (Array.isArray(candidateOutput.quickPrompts)) {
    candidateOutput.quickPrompts.forEach((item) => appendPrompt(item?.prompt));
  }
  if (Array.isArray(candidateOutput.switchPrompts)) {
    candidateOutput.switchPrompts.forEach((item) => appendPrompt(item?.prompt));
  }
  if (Array.isArray(candidateOutput.suggestions)) {
    candidateOutput.suggestions.forEach((item) => {
      if (typeof item === "string") {
        appendPrompt(item);
        return;
      }
      appendPrompt(item?.prompt);
    });
  }

  return prompts;
}

function collectLatestToolPrompts(messages: UIMessage[]) {
  const assistantMessages = [...messages].reverse().filter((message) => message.role === "assistant");
  const result: string[] = [];
  const seen = new Set<string>();

  for (const message of assistantMessages) {
    const toolParts = (message.parts ?? []).filter((part) => {
      const candidate = part as { type?: unknown };
      return typeof candidate.type === "string" && candidate.type.startsWith("tool-");
    });
    if (toolParts.length === 0) {
      continue;
    }

    for (const part of toolParts) {
      const prompts = collectPromptsFromToolOutput((part as { output?: unknown }).output);
      for (const prompt of prompts) {
        const key = normalizePromptText(prompt);
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        result.push(prompt);
        if (result.length >= 3) {
          return result;
        }
      }
    }
    break;
  }

  return result;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const body = (await response.json()) as ApiEnvelope<T>;
  if (!response.ok || !body.success) {
    throw new Error(body.error?.message || `Request failed (${response.status})`);
  }
  return body.data;
}

interface AttachmentItemProps {
  attachment: FileUIPart & { id: string };
  onRemove: (id: string) => void;
}

const AttachmentItem = memo(({ attachment, onRemove }: AttachmentItemProps) => {
  const handleRemove = useCallback(() => onRemove(attachment.id), [onRemove, attachment.id]);
  return (
    <Attachment data={attachment} onRemove={handleRemove}>
      <AttachmentPreview />
      <AttachmentRemove />
    </Attachment>
  );
});

AttachmentItem.displayName = "AttachmentItem";

function PromptInputAttachmentsDisplay() {
  const attachments = usePromptInputAttachments();
  const handleRemove = useCallback((id: string) => attachments.remove(id), [attachments]);

  if (attachments.files.length === 0) {
    return null;
  }

  return (
    <Attachments variant="inline">
      {attachments.files.map((attachment) => (
        <AttachmentItem attachment={attachment} key={attachment.id} onRemove={handleRemove} />
      ))}
    </Attachments>
  );
}

export function GlobalChatWidget() {
  const viewer = useDashboardViewer();
  const appRole = useMemo(() => resolveEffectiveAppRole(viewer.roleCodes), [viewer.roleCodes]);
  const { enabled, setEnabled, effectiveMode, isMobile, open, setOpen, switchToFloating, switchToSplit } =
    useChatDock();
  const pathname = usePathname();
  const pageContext = useMemo(() => buildPageContext(pathname), [pathname]);
  const pageContextRef = useRef<PageContext>(pageContext);
  const scrollBottomRef = useRef<HTMLDivElement | null>(null);
  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const sessionLoadVersionRef = useRef(0);
  const sessionIdRef = useRef<string | null>(null);

  const [mounted, setMounted] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [showTopMask, setShowTopMask] = useState(false);
  const [showBottomMask, setShowBottomMask] = useState(false);

  useEffect(() => {
    pageContextRef.current = pageContext;
  }, [pageContext]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat/stream",
        prepareSendMessagesRequest: ({ id, messages, trigger, messageId, body, ...rest }) => ({
          ...rest,
          body: {
            ...(body ?? {}),
            id,
            messages,
            sessionId: sessionIdRef.current,
            trigger,
            messageId,
            pageContext: pageContextRef.current,
          },
        }),
      }),
    []
  );

  const { messages, sendMessage, status, setMessages, error, clearError } = useChat({
    transport,
  });

  const errorMessage = useMemo(() => {
    if (!error?.message) {
      return null;
    }
    return normalizeErrorMessage(error.message);
  }, [error?.message]);

  const latestToolPrompts = useMemo(() => collectLatestToolPrompts(messages), [messages]);
  const askedPromptSet = useMemo(() => {
    const set = new Set<string>();
    for (const message of messages) {
      if (message.role !== "user") {
        continue;
      }
      const normalized = normalizePromptText(extractText(message.parts));
      if (!normalized) {
        continue;
      }
      set.add(normalized);
    }
    return set;
  }, [messages]);

  const askedIntentSet = useMemo(() => {
    const set = new Set<string>();
    for (const message of messages) {
      if (message.role !== "user") {
        continue;
      }
      const text = extractText(message.parts);
      if (!text) {
        continue;
      }
      for (const key of extractPromptIntentKeys(text)) {
        set.add(key);
      }
    }
    return set;
  }, [messages]);

  const latestToolPromptIntentSet = useMemo(() => {
    const set = new Set<string>();
    for (const prompt of latestToolPrompts) {
      for (const key of extractPromptIntentKeys(prompt)) {
        set.add(key);
      }
    }
    return set;
  }, [latestToolPrompts]);

  const contextualSuggestions = useMemo(() => {
    const pageSuggestions = buildPageSuggestionActions({
      pathname: pageContext.pathname,
      runId: pageContext.runId,
      studentNo: pageContext.studentNo,
      isAdmin: appRole !== "COLLEGE_ADMIN",
      isCollegeRestricted: isCollegeRestrictedRole(appRole),
    });

    const hiddenPromptSet = new Set(latestToolPrompts.map((item) => normalizePromptText(item)));
    const allCandidates = uniqueSuggestions([...pageSuggestions]);

    const strict = allCandidates
      .filter((item) => !hiddenPromptSet.has(normalizePromptText(item.prompt)))
      .filter((item) => {
        const key = resolvePrimaryIntentKey(item);
        return !key || !latestToolPromptIntentSet.has(key);
      })
      .filter((item) => {
        const key = resolvePrimaryIntentKey(item);
        return !key || !askedIntentSet.has(key);
      })
      .filter((item) => !isPromptCoveredByAsked(item.prompt, askedPromptSet));

    if (strict.length >= 3) {
      return strict.slice(0, 3);
    }

    const merged = [...strict];
    const seen = new Set(merged.map((item) => normalizePromptText(item.prompt)));
    for (const item of allCandidates) {
      const key = normalizePromptText(item.prompt);
      if (!key || seen.has(key)) {
        continue;
      }
      merged.push(item);
      seen.add(key);
      if (merged.length >= 3) {
        break;
      }
    }

    return merged.slice(0, 3);
  }, [
    askedPromptSet,
    askedIntentSet,
    latestToolPrompts,
    latestToolPromptIntentSet,
    pageContext.pathname,
    pageContext.runId,
    pageContext.studentNo,
    appRole,
  ]);

  const isSplitMode = effectiveMode === "split" && open && !isMobile;
  const isFloatingMode = effectiveMode === "floating";

  const updateScrollMasks = useCallback((viewport?: HTMLDivElement | null) => {
    const element = viewport ?? scrollViewportRef.current;
    if (!element) {
      setShowTopMask(false);
      setShowBottomMask(false);
      return;
    }

    const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
    const hasOverflow = element.scrollHeight - element.clientHeight > 6;
    const nextTop = hasOverflow && element.scrollTop > 4;
    const nextBottom = hasOverflow && remaining > 4;

    setShowTopMask((prev) => (prev === nextTop ? prev : nextTop));
    setShowBottomMask((prev) => (prev === nextBottom ? prev : nextBottom));
  }, []);

  const syncAutoFollow = useCallback((viewport?: HTMLDivElement | null) => {
    const element = viewport ?? scrollViewportRef.current;
    if (!element) {
      shouldAutoScrollRef.current = true;
      return;
    }
    const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
    shouldAutoScrollRef.current = remaining <= 24;
  }, []);

  const scrollToBottom = useCallback(() => {
    const viewport = scrollViewportRef.current;
    if (!viewport) {
      return;
    }
    viewport.scrollTo({
      top: viewport.scrollHeight,
      behavior: "auto",
    });
    updateScrollMasks(viewport);
  }, [updateScrollMasks]);

  const focusInput = useCallback(() => {
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (effectiveMode === "split") {
      setExpanded(false);
    }
  }, [effectiveMode]);

  useEffect(() => {
    if (!isMobile && effectiveMode === "split" && !open) {
      switchToFloating(false);
    }
  }, [effectiveMode, isMobile, open, switchToFloating]);

  useEffect(() => {
    if (!open) {
      return;
    }
    focusInput();
    shouldAutoScrollRef.current = true;
    window.requestAnimationFrame(() => scrollToBottom());
  }, [focusInput, open, isSplitMode, scrollToBottom]);

  useEffect(() => {
    let cancelled = false;

    async function loadSession() {
      setBootstrapping(true);
      const version = ++sessionLoadVersionRef.current;
      try {
        const payload = await requestJson<SessionResponse>("/api/chat/session");
        if (!cancelled && version === sessionLoadVersionRef.current) {
          sessionIdRef.current = payload.sessionId ?? null;
          setMessages(payload.messages);
          setEnabled(payload.chatEnabled !== false);
        }
      } catch (loadError) {
        if (!cancelled) {
          toast.error(loadError instanceof Error ? loadError.message : "加载聊天会话失败");
        }
      } finally {
        if (!cancelled && version === sessionLoadVersionRef.current) {
          setBootstrapping(false);
        }
      }
    }

    void loadSession();

    return () => {
      cancelled = true;
    };
  }, [setEnabled, setMessages]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const shouldFollow = status !== "ready" || shouldAutoScrollRef.current;
    if (!shouldFollow) {
      window.requestAnimationFrame(() => updateScrollMasks());
      return;
    }

    scrollToBottom();
    const rafA = window.requestAnimationFrame(() => scrollToBottom());
    const rafB = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => scrollToBottom());
    });
    const timeoutA = window.setTimeout(() => scrollToBottom(), 100);
    const timeoutB = window.setTimeout(() => scrollToBottom(), 280);

    return () => {
      window.cancelAnimationFrame(rafA);
      window.cancelAnimationFrame(rafB);
      window.clearTimeout(timeoutA);
      window.clearTimeout(timeoutB);
    };
  }, [messages, open, scrollToBottom, status, updateScrollMasks]);

  useEffect(() => {
    if (!open) {
      setShowTopMask(false);
      setShowBottomMask(false);
      return;
    }

    window.requestAnimationFrame(() => updateScrollMasks());
    const handleResize = () => updateScrollMasks();
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
    };
  }, [bootstrapping, errorMessage, open, updateScrollMasks]);

  useEffect(() => {
    if (!open || typeof window === "undefined" || typeof ResizeObserver === "undefined") {
      return;
    }

    const viewport = scrollViewportRef.current;
    const contentNode = viewport?.firstElementChild as HTMLElement | null;
    if (!viewport || !contentNode) {
      return;
    }

    const observer = new ResizeObserver(() => {
      const shouldFollow = status !== "ready" || shouldAutoScrollRef.current;
      if (shouldFollow) {
        scrollToBottom();
      } else {
        updateScrollMasks(viewport);
      }
    });

    observer.observe(contentNode);
    return () => {
      observer.disconnect();
    };
  }, [messages.length, open, scrollToBottom, status, updateScrollMasks]);

  const handlePromptSubmit = useCallback(
    async (message: PromptInputMessage) => {
      if (status !== "ready") {
        return;
      }

      const text = message.text.trim();
      const hasFiles = message.files.length > 0;

      if (!text) {
        if (hasFiles) {
          toast.info("当前聊天暂不支持附件输入，请输入文字后发送。");
        }
        return;
      }

      if (hasFiles) {
        toast.info("附件上传入口已启用，消息仍以文本为主进行处理。");
      }

      clearError();
      shouldAutoScrollRef.current = true;
      await sendMessage({ text });
    },
    [clearError, sendMessage, status]
  );

  const handleQuickQuestion = useCallback(
    async (question: string) => {
      if (status !== "ready") {
        return;
      }
      clearError();
      shouldAutoScrollRef.current = true;
      await sendMessage({ text: question });
    },
    [clearError, sendMessage, status]
  );

  useEffect(() => {
    const listener = (event: Event) => {
      const customEvent = event as CustomEvent<{ prompt?: string }>;
      const prompt = customEvent.detail?.prompt?.trim();
      if (!enabled || !prompt || status !== "ready") {
        return;
      }
      setOpen(true);
      focusInput();
      clearError();
      void sendMessage({ text: prompt });
    };

    window.addEventListener("chat-widget:prompt", listener);
    return () => {
      window.removeEventListener("chat-widget:prompt", listener);
    };
  }, [clearError, enabled, focusInput, sendMessage, setOpen, status]);

  useEffect(() => {
    const listener = (event: Event) => {
      if (!enabled) {
        return;
      }
      const customEvent = event as CustomEvent<{ expanded?: boolean }>;
      setOpen(true);
      focusInput();
      if (effectiveMode === "floating" && typeof customEvent.detail?.expanded === "boolean") {
        setExpanded(customEvent.detail.expanded);
      }
    };

    window.addEventListener("chat-widget:open", listener);
    return () => {
      window.removeEventListener("chat-widget:open", listener);
    };
  }, [effectiveMode, enabled, focusInput, setOpen]);

  useEffect(() => {
    const listener = (event: Event) => {
      const customEvent = event as CustomEvent<{ chatEnabled?: boolean }>;
      if (typeof customEvent.detail?.chatEnabled === "boolean") {
        setEnabled(customEvent.detail.chatEnabled);
      }
    };

    window.addEventListener("chat-config:changed", listener);
    return () => {
      window.removeEventListener("chat-config:changed", listener);
    };
  }, [setEnabled]);

  if (!enabled) {
    return null;
  }

  async function handleReset() {
    if (status !== "ready") {
      return;
    }
    setResetting(true);
    const resetVersion = ++sessionLoadVersionRef.current;
    try {
      const payload = await requestJson<ResetResponse>("/api/chat/reset", {
        method: "POST",
        body: JSON.stringify({}),
      });
      sessionIdRef.current = payload.sessionId ?? null;
      if (resetVersion === sessionLoadVersionRef.current) {
        setMessages([]);
      }
      setBootstrapping(false);
      clearError();
      toast.success("已清空当前聊天会话");
    } catch (resetError) {
      setBootstrapping(false);
      toast.error(resetError instanceof Error ? resetError.message : "重置聊天会话失败");
    } finally {
      setResetting(false);
    }
  }

  function handleClose() {
    if (isSplitMode) {
      switchToFloating(false);
      return;
    }
    setOpen(false);
  }

  function handleSwitchToSplit() {
    setExpanded(false);
    switchToSplit();
  }

  function handleSwitchToFloating() {
    setExpanded(false);
    switchToFloating(true);
  }

  const chatPanel = open ? (
    <div
      className={cn(
        "pointer-events-auto flex min-h-0 flex-col overflow-hidden border bg-card",
        isSplitMode
          ? "h-[calc(100dvh-var(--header-height))] max-h-[calc(100dvh-var(--header-height))] w-full flex-1 border-0 shadow-none"
          : "shadow-xl transition-[width,height,border-radius] duration-200",
        !isSplitMode &&
          (expanded
            ? "h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] rounded-xl md:w-[min(50vw,900px)]"
            : "h-[min(58dvh,600px)] w-[min(92vw,500px)] rounded-xl")
      )}
    >
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-8 items-center justify-center overflow-hidden rounded-full border border-border/70 bg-background">
            <Image
              src="/robot.png"
              alt="智能助手头像"
              width={32}
              height={32}
              className="size-full object-cover"
            />
          </span>
          <div>
            <div className="text-sm font-medium">智能助手</div>
            <div className="text-xs text-muted-foreground">当前用户：{viewer.name || viewer.email}</div>
          </div>
        </div>
        <div
          data-slot="button-group"
          className="inline-flex items-center overflow-hidden rounded-md border border-border/70"
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-none"
            onClick={() => void handleReset()}
            disabled={resetting || status !== "ready"}
          >
            <IconTrash data-icon="inline-start" />
            清空
          </Button>
          {isFloatingMode && !isMobile ? (
            <>
              <span className="h-3.5 w-px bg-border/80" />
              <Button type="button" variant="ghost" size="sm" className="rounded-none" onClick={handleSwitchToSplit}>
                <IconArrowsMaximize data-icon="inline-start" />
                分屏
              </Button>
            </>
          ) : null}
          {isSplitMode ? (
            <>
              <span className="h-3.5 w-px bg-border/80" />
              <Button type="button" variant="ghost" size="sm" className="rounded-none" onClick={handleSwitchToFloating}>
                <IconArrowsMinimize data-icon="inline-start" />
                浮窗
              </Button>
            </>
          ) : null}
          {isFloatingMode ? (
            <>
              <span className="h-3.5 w-px bg-border/80" />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-none"
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded ? <IconArrowsMinimize data-icon="inline-start" /> : <IconArrowsMaximize data-icon="inline-start" />}
                {expanded ? "还原" : "放大"}
              </Button>
            </>
          ) : null}
          <span className="h-3.5 w-px bg-border/80" />
          <Button type="button" variant="ghost" size="sm" className="rounded-none" onClick={handleClose}>
            <IconX data-icon="inline-start" />
            收起
          </Button>
        </div>
      </div>

      <div className="relative h-0 min-h-0 flex-1 overflow-hidden">
        <ScrollArea
          className="chat-split-scrollbar h-full min-h-0"
          viewportRef={scrollViewportRef}
          onViewportScroll={(event) => {
            syncAutoFollow(event.currentTarget);
            updateScrollMasks(event.currentTarget);
          }}
          scrollbarClassName="data-vertical:w-2 data-horizontal:h-2"
        >
          <Conversation>
            <ConversationContent>
              {bootstrapping ? (
                <div className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                  <IconLoader2 className="size-4 animate-spin" />
                  正在加载聊天记录...
                </div>
              ) : messages.length === 0 ? (
                <ConversationEmptyState
                  title="你好，我是智能助手"
                  description="我可以直接给你批次状态卡片、下载入口，或学生消费趋势图。"
                />
              ) : (
                messages.map((message) => {
                  const isUser = message.role === "user";
                  const text = extractText(message.parts);

                  return (
                    <Message key={message.id} from={isUser ? "user" : "assistant"}>
                      {text ? (
                        <MessageContent data-from={isUser ? "user" : "assistant"}>
                          <MessageResponse>
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
                          </MessageResponse>
                        </MessageContent>
                      ) : null}

                      {message.parts
                        .filter((part) => part.type.startsWith("tool-"))
                        .map((part, index) => (
                          <div key={`${message.id}-tool-${index}`} className="w-full max-w-[96%]">
                            <ChatToolResult part={part as never} />
                          </div>
                        ))}
                    </Message>
                  );
                })
              )}

              {status === "submitted" || status === "streaming" ? (
                <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                  <IconLoader2 className="size-3.5 animate-spin" />
                  助手正在思考...
                </div>
              ) : null}

              {errorMessage ? (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  <div className="mb-1 font-medium">请求失败</div>
                  <div>{errorMessage}</div>
                </div>
              ) : null}
              <div ref={scrollBottomRef} />
            </ConversationContent>
          </Conversation>
        </ScrollArea>
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 z-10 h-5 bg-gradient-to-b from-card via-card/85 to-transparent transition-opacity duration-150",
            showTopMask ? "opacity-100" : "opacity-0"
          )}
        />
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 z-10 h-6 bg-gradient-to-t from-card via-card/90 to-transparent transition-opacity duration-150",
            showBottomMask ? "opacity-100" : "opacity-0"
          )}
        />
      </div>

      <PromptInputProvider>
        <div className="p-3 pt-2">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {contextualSuggestions.map((item) => (
              <Button
                key={`toolbar-${item.prompt}`}
                type="button"
                size="sm"
                variant="secondary"
                className="h-6 rounded-full px-2.5 text-[11px] font-normal"
                onClick={() => void handleQuickQuestion(item.prompt)}
                disabled={isChatBusy(status)}
              >
                {item.label}
              </Button>
            ))}
          </div>
            <PromptInput
              globalDrop
              multiple
            onSubmit={(message) => void handlePromptSubmit(message)}
            className="gap-2 rounded-xl border border-border/80 bg-background p-2"
            >
              <PromptInputAttachmentsDisplay />
              <PromptInputBody>
              <PromptInputTextarea
                ref={inputRef}
                className="max-h-28 min-h-10 text-sm"
                disabled={isChatBusy(status)}
                placeholder="输入问题，例如：帮我看最新批次的状态并给出下载入口"
              />
              </PromptInputBody>
              <PromptInputFooter className="justify-end pt-0">
                <PromptInputSubmit
                  disabled={isChatBusy(status)}
                  status={status}
              />
            </PromptInputFooter>
          </PromptInput>
        </div>
      </PromptInputProvider>
    </div>
  ) : null;

  if (isSplitMode) {
    return <div className="flex h-full min-h-0 flex-1 flex-col">{chatPanel}</div>;
  }

  const floatingShell = (
    <div
      className={cn(
        "pointer-events-none fixed z-30 flex flex-col items-end gap-3",
        open && expanded ? "top-2 right-2 bottom-2" : "right-4 bottom-4"
      )}
    >
      {chatPanel}
      {isFloatingMode && !open ? (
        <Button
          type="button"
          size="icon"
          className="pointer-events-auto size-12 rounded-full shadow-lg"
          onClick={() => setOpen(true)}
        >
          <span className="inline-flex size-8 items-center justify-center overflow-hidden rounded-full">
            <Image
              src="/robot.png"
              alt="打开智能助手"
              width={32}
              height={32}
              className="size-full object-cover"
            />
          </span>
          <span className="sr-only">打开智能助手</span>
        </Button>
      ) : null}
    </div>
  );

  if (!mounted) {
    return null;
  }

  return createPortal(floatingShell, document.body);
}
