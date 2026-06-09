#!/usr/bin/env node

/**
 * Chat assistant business smoke test.
 * - Authenticates with Better Auth email/password.
 * - Replays representative prompts against /api/chat/stream.
 * - Classifies failures by stage: intent / inference / tool.
 */

const BASE_URL = process.env.CHAT_SMOKE_BASE_URL || "http://localhost:3050";
const EMAIL = process.env.CHAT_SMOKE_EMAIL || "admin@example.com";
const PASSWORD = process.env.CHAT_SMOKE_PASSWORD || "ChangeMe_123456!";

const ISSUE_INTENT = "意图识别出的问题";
const ISSUE_INFERENCE = "推断函数出的问题";
const ISSUE_TOOL = "工具函数出的问题";

const BASE_CASES = [
  {
    id: "chat-who-are-you",
    prompt: "你是谁",
    pathname: "/dashboard/runs",
    expectNoTool: true,
    expectedFinishReasons: ["stop", "length"],
  },
  {
    id: "chat-who-am-i",
    prompt: "我是谁",
    pathname: "/dashboard/runs",
    expectedTools: ["viewer-profile-card"],
    validateOutput(output) {
      return output && output.cardType === "viewer-profile-card";
    },
  },
  {
    id: "run-summary",
    prompt: "查看最新批次状态",
    pathname: "/dashboard/runs",
    expectedTools: ["run-summary-card"],
    validateOutput(output) {
      return (
        output &&
        output.cardType === "run-summary-card" &&
        typeof output.candidateCount === "number"
      );
    },
  },
  {
    id: "run-summary-state-progress",
    prompt: "查看批次12的状态和进度",
    pathname: "/dashboard/runs",
    expectedTools: ["run-summary-card"],
    validateOutput(output) {
      return output && output.cardType === "run-summary-card";
    },
  },
  {
    id: "run-candidate-structure",
    prompt: "查看当前批次匹配结构分布",
    pathname: "/dashboard/runs",
    expectedTools: ["run-candidate-structure-card"],
    validateOutput(output) {
      return output && output.cardType === "run-candidate-structure-card";
    },
  },
  {
    id: "run-candidate-overview",
    prompt: "查看候选学生总览",
    pathname: "/dashboard/runs",
    expectNoTool: true,
    expectedTextIncludes: ["确认一下你的意图"],
    expectedFinishReasons: ["stop", "length"],
  },
  {
    id: "run-candidate-list-poverty-keyword",
    prompt: "查看最新贫困生候选人名单",
    pathname: "/dashboard/runs",
    expectNoTool: true,
    expectedTextIncludes: ["确认一下你的意图"],
    expectedFinishReasons: ["stop", "length"],
  },
  {
    id: "run-candidate-structure-explicit",
    prompt: "展示候选学生学院比例分布",
    pathname: "/dashboard/runs",
    expectedTools: ["run-candidate-structure-card"],
    validateOutput(output) {
      return output && output.cardType === "run-candidate-structure-card";
    },
  },
  {
    id: "download-actions",
    prompt: "给我下载名单和报告",
    pathname: "/dashboard/runs",
    expectedTools: ["download-actions-card"],
    validateOutput(output) {
      return output && output.cardType === "download-actions-card";
    },
  },
  {
    id: "download-report-preview",
    prompt: "查看总结报告",
    pathname: "/dashboard/runs",
    expectedTools: ["download-actions-card"],
    validateOutput(output) {
      return output && output.cardType === "download-actions-card";
    },
  },
  {
    id: "counselor-overview",
    prompt: "辅导员总数和班级总数是多少",
    pathname: "/dashboard/counselor-classes",
    expectedTools: ["counselor-overview-card"],
    validateOutput(output) {
      return output && output.cardType === "counselor-overview-card";
    },
  },
  {
    id: "counselor-class-load-top",
    prompt: "带学生数最多的辅导员 Top10",
    pathname: "/dashboard/counselor-classes",
    expectedTools: ["counselor-class-load-top-card"],
    validateOutput(output) {
      return output && output.cardType === "counselor-class-load-top-card";
    },
  },
  {
    id: "counselor-student-load-top",
    prompt: "带学生人数最多的辅导员 Top10",
    pathname: "/dashboard/counselor-classes",
    expectedTools: ["counselor-student-load-top-card"],
    validateOutput(output) {
      return output && output.cardType === "counselor-student-load-top-card";
    },
  },
  {
    id: "counselor-college-distribution",
    prompt: "展示各学院辅导员比例分布",
    pathname: "/dashboard/counselor-classes",
    expectedTools: ["counselor-college-distribution-card"],
    validateOutput(output) {
      return output && output.cardType === "counselor-college-distribution-card";
    },
  },
  {
    id: "transactions-monthly-trend",
    prompt: "展示月度交易笔数和金额趋势",
    pathname: "/dashboard/card-transactions",
    expectedTools: ["transactions-monthly-trend-card"],
    validateOutput(output) {
      return (
        output &&
        output.cardType === "transactions-monthly-trend-card" &&
        Array.isArray(output.monthly)
      );
    },
  },
  {
    id: "transactions-data-range",
    prompt: "原始数据区间到哪一天",
    pathname: "/dashboard/card-transactions",
    expectedTools: ["transactions-data-range-card"],
    validateOutput(output) {
      return (
        output &&
        output.cardType === "transactions-data-range-card" &&
        output.dataRange &&
        typeof output.dataRange.endDate === "string"
      );
    },
  },
  {
    id: "students-overview",
    prompt: "学生总数是多少",
    pathname: "/dashboard/students",
    expectedTools: ["students-overview-card"],
    validateOutput(output) {
      return (
        output &&
        output.cardType === "students-overview-card" &&
        typeof output.totalStudents === "number"
      );
    },
  },
  {
    id: "latest-list-download-entry",
    prompt: "给我最新批次名单下载入口",
    pathname: "/dashboard/runs",
    expectedTools: ["download-actions-card"],
    validateOutput(output) {
      return output && output.cardType === "download-actions-card";
    },
  },
  {
    id: "student-lookup-generic",
    prompt: "查询某同学的学生详情",
    pathname: "/dashboard/students",
    expectedTools: ["student-lookup-card"],
    validateOutput(output) {
      return output && output.cardType === "student-lookup-card";
    },
  },
  {
    id: "students-grade-query",
    prompt: "查看25级学生情况",
    pathname: "/dashboard/students",
    expectedTools: ["students-grade-query-card"],
    expectedInput(input) {
      return Boolean(input && typeof input.grade === "string" && input.grade.trim().length > 0);
    },
    validateOutput(output) {
      return output && output.cardType === "students-grade-query-card";
    },
  },
  {
    id: "students-college-query",
    prompt: "查看信息学院学生情况",
    pathname: "/dashboard/students",
    expectedTools: ["students-college-query-card"],
    expectedInput(input) {
      return Boolean(
        input && typeof input.collegeName === "string" && input.collegeName.includes("学院")
      );
    },
    validateOutput(output) {
      return output && output.cardType === "students-college-query-card";
    },
  },
  {
    id: "student-lookup-by-name",
    prompt: "查询王文博的学生详情",
    pathname: "/dashboard/students",
    expectedTools: ["student-lookup-card"],
    expectedInput(input) {
      return Boolean(
        input &&
          typeof input.studentName === "string" &&
          input.studentName.trim().length > 0 &&
          !input.studentNo
      );
    },
    validateOutput(output) {
      return output && output.cardType === "student-lookup-card";
    },
  },
  {
    id: "student-portrait-by-name",
    prompt: "雷海艺的个人画像",
    pathname: "/dashboard/students",
    expectedTools: ["student-lookup-card"],
    expectedInput(input) {
      return Boolean(
        input &&
          typeof input.studentName === "string" &&
          input.studentName.trim() === "雷海艺"
      );
    },
    validateOutput(output) {
      return output && output.cardType === "student-lookup-card";
    },
  },
  {
    id: "student-consumption-needs-confirmation",
    prompt: "查看过去30天消费情况",
    pathname: "/dashboard/students",
    expectedTools: ["student-lookup-card"],
    expectedInput(input) {
      return Boolean(input && input.sourceIntent === "student-consumption-range-card");
    },
    validateOutput(output) {
      return (
        output &&
        output.cardType === "student-lookup-card" &&
        output.status === "not_found" &&
        Array.isArray(output.suggestions)
      );
    },
  },
  {
    id: "student-non-candidate-reason-needs-identity",
    prompt: "为什么未被纳入资助关注",
    pathname: "/dashboard/runs",
    expectedTools: ["student-non-candidate-explain-card"],
    validateOutput(output) {
      return (
        output &&
        output.cardType === "student-non-candidate-explain-card" &&
        output.status === "not_found"
      );
    },
  },
  {
    id: "student-non-candidate-reason-by-no",
    prompt: "为什么学号 {{sampleStudentNo}} 未被纳入资助关注",
    pathname: "/dashboard/runs",
    expectedTools: ["student-non-candidate-explain-card"],
    expectedInput(input) {
      return Boolean(input && typeof input.studentNo === "string" && input.studentNo.trim().length > 0);
    },
    validateOutput(output) {
      return (
        output &&
        output.cardType === "student-non-candidate-explain-card" &&
        output.status === "ready"
      );
    },
  },
  {
    id: "student-candidate-diagnosis-by-no",
    prompt: "学号 {{sampleStudentNo}} 是隐形贫困生吗",
    pathname: "/dashboard/runs",
    expectNoTool: true,
    expectedTextIncludes: ["结论", "关键指标"],
    expectedFinishReasons: ["stop", "length"],
  },
  {
    id: "student-candidate-reason-by-no",
    prompt: "为什么学号 {{sampleStudentNo}} 是贫困生",
    pathname: "/dashboard/runs",
    expectNoTool: true,
    expectedTextIncludes: ["结论", "判定依据"],
    expectedFinishReasons: ["stop", "length"],
  },
  {
    id: "college-candidate-list",
    prompt: "查看{{sampleCollegeName}}有哪些隐形贫困生",
    pathname: "/dashboard/runs",
    expectNoTool: true,
    expectedTextIncludes: ["学院隐形贫困生名单"],
    expectedFinishReasons: ["stop", "length"],
  },
  {
    id: "student-consumption-by-no",
    prompt: "查看学号 {{sampleStudentNo}} 过去30天消费情况",
    pathname: "/dashboard/students",
    expectedTools: ["student-consumption-range-card"],
    expectedInput(input) {
      return Boolean(
        input &&
          typeof input.studentNo === "string" &&
          input.studentNo.trim().length > 0 &&
          input.rangeType === "last30d"
      );
    },
    validateOutput(output) {
      return output && output.cardType === "student-consumption-range-card";
    },
  },
  {
    id: "student-trend-by-no",
    prompt: "查看学号 {{sampleStudentNo}} 的消费趋势",
    pathname: "/dashboard/students",
    expectedTools: ["student-trend-chart-card"],
    expectedInput(input) {
      return Boolean(input && typeof input.studentNo === "string" && input.studentNo.trim().length > 0);
    },
    validateOutput(output) {
      return output && output.cardType === "student-trend-chart-card";
    },
  },
  {
    id: "student-trend-needs-confirmation",
    prompt: "查看某位学生的消费趋势",
    pathname: "/dashboard/students",
    expectedTools: ["student-lookup-card"],
    expectedInput(input) {
      return Boolean(input && input.sourceIntent === "student-trend-chart-card");
    },
    validateOutput(output) {
      return output && output.cardType === "student-lookup-card";
    },
  },
];

function applyPromptTemplate(template, vars) {
  if (!template || typeof template !== "string") {
    return template;
  }
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_match, key) => {
    const value = vars[key];
    return typeof value === "string" && value.trim().length > 0 ? value.trim() : "";
  });
}

async function requestJsonWithCookie(path, cookieHeader) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: "GET",
    headers: {
      cookie: cookieHeader,
    },
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`请求失败 ${path}: HTTP ${response.status} ${text.slice(0, 180)}`);
  }

  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`请求失败 ${path}: 非 JSON 响应`);
  }

  if (!body || body.success !== true) {
    throw new Error(`请求失败 ${path}: ${body?.error?.message || "unknown error"}`);
  }

  return body.data ?? null;
}

async function resolveRuntimePromptVars(cookieHeader) {
  const runsData = await requestJsonWithCookie("/api/stat/runs?page=1&pageSize=1&status=SUCCESS", cookieHeader);
  const latestRunId = runsData?.items?.[0]?.id;

  if (typeof latestRunId !== "string" || latestRunId.trim().length === 0) {
    throw new Error("未找到可用的 SUCCESS 批次，无法解析名单导向学号。");
  }

  const runResultsData = await requestJsonWithCookie(
    `/api/stat/runs/${encodeURIComponent(latestRunId)}/results?page=1&pageSize=100`,
    cookieHeader
  );
  const runResultItems = Array.isArray(runResultsData?.items) ? runResultsData.items : [];
  const sampleStudentFromRun =
    runResultItems.find((item) => typeof item?.student?.studentNo === "string")?.student?.studentNo ?? null;
  const sampleCollegeFromRun =
    runResultItems.find((item) => typeof item?.student?.collegeName === "string")?.student?.collegeName ??
    null;

  if (sampleStudentFromRun) {
    return {
      sampleStudentNo: sampleStudentFromRun,
      sampleCollegeName:
        typeof sampleCollegeFromRun === "string" && sampleCollegeFromRun.trim().length > 0
          ? sampleCollegeFromRun.trim()
          : "信息学院",
    };
  }

  const studentsData = await requestJsonWithCookie("/api/students?page=1&pageSize=1", cookieHeader);
  const sampleStudentFromStudents = studentsData?.items?.[0]?.studentNo;
  if (typeof sampleStudentFromStudents === "string" && sampleStudentFromStudents.trim().length > 0) {
    const sampleCollegeFromStudents = studentsData?.items?.[0]?.collegeName;
    return {
      sampleStudentNo: sampleStudentFromStudents,
      sampleCollegeName:
        typeof sampleCollegeFromStudents === "string" && sampleCollegeFromStudents.trim().length > 0
          ? sampleCollegeFromStudents.trim()
          : "信息学院",
    };
  }

  throw new Error("未能解析可用学号，无法执行名单导向 smoke 用例。");
}

function buildRuntimeCases(vars) {
  return BASE_CASES.map((item) => ({
    ...item,
    prompt: applyPromptTemplate(item.prompt, vars),
  }));
}

function buildCookieHeader(setCookies) {
  const pairs = [];
  for (const item of setCookies) {
    if (!item || typeof item !== "string") {
      continue;
    }
    const pair = item.split(";")[0]?.trim();
    if (pair) {
      pairs.push(pair);
    }
  }
  return pairs.join("; ");
}

function parseSseEvents(raw) {
  const events = [];
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    if (!line.startsWith("data:")) {
      continue;
    }
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") {
      continue;
    }
    try {
      events.push(JSON.parse(payload));
    } catch {
      events.push({ type: "unparsed", payload });
    }
  }
  return events;
}

function firstOfType(events, type) {
  return events.find((item) => item && item.type === type) || null;
}

function classifyFailure(caseItem, toolName, toolInput, toolOutput, reason) {
  if (!toolName) {
    return {
      stage: ISSUE_INTENT,
      reason: reason || "未触发任何工具（进入了文本回答或失败链路）。",
    };
  }

  if (!caseItem.expectedTools.includes(toolName)) {
    return {
      stage: ISSUE_INTENT,
      reason:
        reason ||
        `工具路由错误：期望 ${caseItem.expectedTools.join(" / ")}，实际 ${toolName}`,
    };
  }

  if (typeof caseItem.expectedInput === "function" && !caseItem.expectedInput(toolInput)) {
    return {
      stage: ISSUE_INFERENCE,
      reason: reason || `参数推断不符合预期：${JSON.stringify(toolInput)}`,
    };
  }

  if (!toolOutput) {
    return {
      stage: ISSUE_TOOL,
      reason: reason || "工具输出为空。",
    };
  }

  if (typeof caseItem.validateOutput === "function" && !caseItem.validateOutput(toolOutput)) {
    return {
      stage: ISSUE_TOOL,
      reason: reason || `工具输出校验失败：${JSON.stringify(toolOutput).slice(0, 260)}`,
    };
  }

  return {
    stage: ISSUE_TOOL,
    reason: reason || "未知失败。",
  };
}

async function login() {
  const response = await fetch(`${BASE_URL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: BASE_URL,
      referer: `${BASE_URL}/login`,
    },
    body: JSON.stringify({
      email: EMAIL,
      password: PASSWORD,
      rememberMe: true,
    }),
  });

  if (!response.ok) {
    const bodyText = await response.text();
    throw new Error(`登录失败: ${response.status} ${bodyText}`);
  }

  const setCookies = response.headers.getSetCookie?.() ?? [];
  const cookieHeader = buildCookieHeader(setCookies);
  if (!cookieHeader) {
    throw new Error("登录成功但未拿到会话 Cookie，无法继续测试。");
  }

  return cookieHeader;
}

async function requestChatStream(cookieHeader, caseItem) {
  const body = {
    id: `chat-smoke-${caseItem.id}`,
    trigger: "submit-message",
    messages: [
      {
        id: `msg-${caseItem.id}`,
        role: "user",
        parts: [{ type: "text", text: caseItem.prompt }],
      },
    ],
    pageContext: {
      pathname: caseItem.pathname,
    },
  };

  const response = await fetch(`${BASE_URL}/api/chat/stream`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: cookieHeader,
    },
    body: JSON.stringify(body),
  });

  const text = await response.text();
  if (!response.ok) {
    return {
      ok: false,
      httpStatus: response.status,
      error: `HTTP ${response.status}: ${text.slice(0, 260)}`,
      toolName: null,
      toolInput: null,
      toolOutput: null,
      assistantText: "",
      events: [],
    };
  }

  const events = parseSseEvents(text);
  const toolInputEvent = firstOfType(events, "tool-input-available");
  const toolOutputEvent = firstOfType(events, "tool-output-available");
  const errorEvent = firstOfType(events, "error");
  const finishEvent = firstOfType(events, "finish");
  const assistantText = events
    .filter((item) => item && item.type === "text-delta" && typeof item.delta === "string")
    .map((item) => item.delta)
    .join("")
    .trim();

  if (errorEvent) {
    return {
      ok: false,
      httpStatus: response.status,
      error: `stream error: ${JSON.stringify(errorEvent).slice(0, 260)}`,
      toolName: toolInputEvent?.toolName ?? null,
      toolInput: toolInputEvent?.input ?? null,
      toolOutput: toolOutputEvent?.output ?? null,
      finishReason: finishEvent?.finishReason ?? null,
      assistantText,
      events,
    };
  }

  return {
    ok: true,
    httpStatus: response.status,
    error: null,
    toolName: toolInputEvent?.toolName ?? null,
    toolInput: toolInputEvent?.input ?? null,
    toolOutput: toolOutputEvent?.output ?? null,
    finishReason: finishEvent?.finishReason ?? null,
    assistantText,
    events,
  };
}

async function main() {
  const startedAt = Date.now();
  const cookieHeader = await login();
  const runtimePromptVars = await resolveRuntimePromptVars(cookieHeader);
  const cases = buildRuntimeCases(runtimePromptVars);

  const summary = {
    total: cases.length,
    passed: 0,
    failed: 0,
    byStage: {
      [ISSUE_INTENT]: 0,
      [ISSUE_INFERENCE]: 0,
      [ISSUE_TOOL]: 0,
    },
    details: [],
  };

  for (const caseItem of cases) {
    const result = await requestChatStream(cookieHeader, caseItem);

    if (!result.ok) {
      const issue = classifyFailure(
        caseItem,
        result.toolName,
        result.toolInput,
        result.toolOutput,
        result.error
      );
      summary.failed += 1;
      summary.byStage[issue.stage] += 1;
      summary.details.push({
        id: caseItem.id,
        prompt: caseItem.prompt,
        pass: false,
        stage: issue.stage,
        reason: issue.reason,
        toolName: result.toolName,
        finishReason: result.finishReason ?? null,
      });
      continue;
    }

    const toolName = result.toolName;
    const toolInput = result.toolInput;
    const toolOutput = result.toolOutput;
    const assistantText = typeof result.assistantText === "string" ? result.assistantText : "";

    let issue = null;
    if (caseItem.expectNoTool) {
      if (toolName) {
        issue = {
          stage: ISSUE_INTENT,
          reason: `不应触发工具，实际触发了 ${toolName}`,
        };
      } else if (
        Array.isArray(caseItem.expectedFinishReasons) &&
        caseItem.expectedFinishReasons.length > 0 &&
        !caseItem.expectedFinishReasons.includes(result.finishReason)
      ) {
        issue = {
          stage: ISSUE_INTENT,
          reason: `结束原因不符合预期，实际 ${result.finishReason}`,
        };
      } else if (
        Array.isArray(caseItem.expectedTextIncludes) &&
        caseItem.expectedTextIncludes.length > 0 &&
        !caseItem.expectedTextIncludes.every(
          (snippet) => typeof snippet === "string" && assistantText.includes(snippet)
        )
      ) {
        issue = {
          stage: ISSUE_INTENT,
          reason: `文本响应缺少预期片段：${JSON.stringify(caseItem.expectedTextIncludes)}`,
        };
      }
    } else if (!toolName || !caseItem.expectedTools.includes(toolName)) {
      issue = classifyFailure(caseItem, toolName, toolInput, toolOutput, null);
    } else if (typeof caseItem.expectedInput === "function" && !caseItem.expectedInput(toolInput)) {
      issue = classifyFailure(caseItem, toolName, toolInput, toolOutput, null);
    } else if (!toolOutput) {
      issue = classifyFailure(caseItem, toolName, toolInput, toolOutput, null);
    } else if (typeof caseItem.validateOutput === "function" && !caseItem.validateOutput(toolOutput)) {
      issue = classifyFailure(caseItem, toolName, toolInput, toolOutput, null);
    }

    if (issue) {
      summary.failed += 1;
      summary.byStage[issue.stage] += 1;
      summary.details.push({
        id: caseItem.id,
        prompt: caseItem.prompt,
        pass: false,
        stage: issue.stage,
        reason: issue.reason,
        toolName,
        finishReason: result.finishReason ?? null,
        assistantText: assistantText.slice(0, 200),
      });
    } else {
      summary.passed += 1;
      summary.details.push({
        id: caseItem.id,
        prompt: caseItem.prompt,
        pass: true,
        stage: null,
        reason: null,
        toolName,
        finishReason: result.finishReason ?? null,
        assistantText: assistantText.slice(0, 120),
      });
    }
  }

  const durationMs = Date.now() - startedAt;

  console.log(JSON.stringify({ durationMs, summary }, null, 2));

  if (summary.failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        fatal: true,
        message: error instanceof Error ? error.message : String(error),
      },
      null,
      2
    )
  );
  process.exitCode = 1;
});
