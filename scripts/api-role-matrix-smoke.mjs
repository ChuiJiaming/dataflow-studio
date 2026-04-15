#!/usr/bin/env node

/**
 * API role matrix smoke test
 * - Validates internal session APIs against 4-role matrix.
 * - Validates PAT(Open API) parity with in-site access scope.
 * - Focuses on SCHOOL_ADMIN / COLLEGE_ADMIN behavior and college isolation.
 */

import "dotenv/config";
import crypto from "node:crypto";

import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const BASE_URL = process.env.ROLE_MATRIX_BASE_URL || "http://localhost:3000";
const ADMIN_EMAIL = process.env.ROLE_MATRIX_ADMIN_EMAIL || "admin@example.com";
const ADMIN_PASSWORD = process.env.ROLE_MATRIX_ADMIN_PASSWORD || "ChangeMe_123456!";
const TEMP_PASSWORD = process.env.ROLE_MATRIX_TEMP_PASSWORD || "ChangeMe_123456!";
const KEEP_FIXTURES = process.env.ROLE_MATRIX_KEEP_FIXTURES === "1";

const ALL_OPEN_SCOPES = ["runs.read", "data.read", "download.read", "chat"];

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: requireEnv("DATABASE_URL"),
  }),
});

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

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function normalizeId(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (typeof value === "number" || typeof value === "string") {
    const text = String(value).trim();
    return text.length > 0 ? text : null;
  }
  return null;
}

function pushResult(summary, item) {
  summary.total += 1;
  if (item.skipped) {
    summary.skipped += 1;
  } else if (item.pass) {
    summary.passed += 1;
  } else {
    summary.failed += 1;
  }
  summary.details.push(item);
}

function recordCheck(summary, input) {
  pushResult(summary, {
    role: input.role,
    id: input.id,
    pass: input.pass,
    skipped: false,
    expected: input.expected,
    actual: input.actual,
    detail: input.detail || null,
  });
}

function recordSkip(summary, input) {
  pushResult(summary, {
    role: input.role,
    id: input.id,
    pass: true,
    skipped: true,
    expected: input.expected ?? null,
    actual: null,
    detail: input.detail || null,
  });
}

async function requestRaw(input) {
  const url = `${BASE_URL}${input.path}`;
  const headers = {
    ...(input.headers || {}),
  };

  if (input.cookie) {
    headers.cookie = input.cookie;
  }
  if (input.token) {
    headers.authorization = `Bearer ${input.token}`;
  }
  if (input.body !== undefined && headers["content-type"] === undefined) {
    headers["content-type"] = "application/json";
  }

  const response = await fetch(url, {
    method: input.method || "GET",
    headers,
    body:
      input.body === undefined
        ? undefined
        : typeof input.body === "string"
          ? input.body
          : JSON.stringify(input.body),
  });

  const text = await response.text();
  const json = safeJsonParse(text);

  return {
    status: response.status,
    ok: response.ok,
    headers: response.headers,
    text,
    json,
  };
}

async function login(email, password) {
  const response = await fetch(`${BASE_URL}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: BASE_URL,
      referer: `${BASE_URL}/login`,
    },
    body: JSON.stringify({
      email,
      password,
      rememberMe: true,
    }),
  });

  if (!response.ok) {
    const bodyText = await response.text();
    throw new Error(`登录失败(${email}): ${response.status} ${bodyText}`);
  }

  const setCookies = response.headers.getSetCookie?.() ?? [];
  const cookieHeader = buildCookieHeader(setCookies);
  if (!cookieHeader) {
    throw new Error(`登录成功但未拿到会话 Cookie: ${email}`);
  }

  return cookieHeader;
}

function nowTag() {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const min = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  const rand = Math.random().toString(36).slice(2, 8);
  return `${mm}${dd}${hh}${min}${ss}-${rand}`;
}

async function createTempUser(adminCookie, input) {
  const response = await requestRaw({
    path: "/api/admin/users",
    method: "POST",
    cookie: adminCookie,
    body: {
      loginType: "LOCAL",
      name: input.name,
      email: input.email,
      password: TEMP_PASSWORD,
      roleType: input.roleType,
      collegeScopes: input.collegeScopes ?? [],
    },
  });

  if (response.status !== 200 || !response.json?.success) {
    throw new Error(
      `创建测试用户失败(${input.roleType}): HTTP ${response.status} ${response.text.slice(0, 260)}`
    );
  }

  return response.json.data;
}

async function deleteTempUser(adminCookie, userId) {
  await requestRaw({
    path: `/api/admin/users/${encodeURIComponent(userId)}`,
    method: "DELETE",
    cookie: adminCookie,
  });
}

async function createPatToken(input) {
  const tokenRaw = `pat_${crypto.randomBytes(32).toString("base64url")}`;
  const tokenHash = crypto.createHash("sha256").update(tokenRaw).digest("hex");
  const created = await prisma.apiAccessToken.create({
    data: {
      userId: input.userId,
      createdBy: input.createdBy,
      label: input.label,
      tokenPrefix: tokenRaw.slice(0, 16),
      tokenValue: tokenRaw,
      tokenHash,
      scopes: ALL_OPEN_SCOPES,
    },
    select: {
      id: true,
    },
  });

  return {
    tokenId: created.id,
    token: tokenRaw,
  };
}

function extractEnvelopeData(response) {
  if (!response.json || typeof response.json !== "object") {
    return null;
  }
  if (response.json.success !== true) {
    return null;
  }
  return response.json.data ?? null;
}

async function prepareFixtureContext(adminCookie) {
  const runsResponse = await requestRaw({
    path: "/api/stat/runs?page=1&pageSize=50&status=SUCCESS",
    cookie: adminCookie,
  });

  if (runsResponse.status !== 200 || runsResponse.json?.success !== true) {
    throw new Error(`读取成功批次失败: HTTP ${runsResponse.status}`);
  }

  const runs = runsResponse.json.data?.items ?? [];
  if (runs.length === 0) {
    throw new Error("当前系统没有 SUCCESS 批次，无法执行角色矩阵校验。");
  }

  const latestRunId = normalizeId(runs[0]?.id);
  const oldRunId = normalizeId(runs[1]?.id);
  if (!latestRunId) {
    throw new Error("无法解析最新 SUCCESS 批次 ID。");
  }

  const latestRunDetailResponse = await requestRaw({
    path: `/api/stat/runs/${latestRunId}`,
    cookie: adminCookie,
  });
  if (latestRunDetailResponse.status !== 200 || latestRunDetailResponse.json?.success !== true) {
    throw new Error(`读取最新批次详情失败: HTTP ${latestRunDetailResponse.status}`);
  }

  const runData = latestRunDetailResponse.json.data;
  const ruleId = normalizeId(runData?.task?.rule?.id);
  const startDate = typeof runData?.task?.startDate === "string" ? runData.task.startDate.slice(0, 10) : null;
  const endDate = typeof runData?.task?.endDate === "string" ? runData.task.endDate.slice(0, 10) : null;

  if (!ruleId || !startDate || !endDate) {
    throw new Error("无法从最新批次提取创建任务所需的 ruleId/startDate/endDate。");
  }

  const loadResults = async (isCandidate) => {
    const response = await requestRaw({
      path: `/api/stat/runs/${latestRunId}/results?page=1&pageSize=100&isCandidate=${isCandidate}`,
      cookie: adminCookie,
    });
    if (response.status !== 200 || response.json?.success !== true) {
      throw new Error(`读取批次结果失败(isCandidate=${isCandidate}): HTTP ${response.status}`);
    }
    return response.json.data?.items ?? [];
  };

  let latestRunResults = await loadResults(true);
  if (latestRunResults.length === 0) {
    latestRunResults = await loadResults(false);
  }
  if (latestRunResults.length === 0) {
    throw new Error("最新 SUCCESS 批次结果为空，无法校验学院隔离。");
  }

  const inScopeRow = latestRunResults[0];
  const scopeCollegeCode = inScopeRow?.student?.collegeCode?.trim?.() || inScopeRow?.student?.collegeCode || null;
  const inScopeStudentNo = inScopeRow?.student?.studentNo || null;
  if (!scopeCollegeCode || !inScopeStudentNo) {
    throw new Error("无法从最新批次结果提取学院管理员绑定学院与样本学号。");
  }

  const outScopeRow = latestRunResults.find(
    (item) => item?.student?.collegeCode && item.student.collegeCode !== scopeCollegeCode
  );

  let outCollegeCode = outScopeRow?.student?.collegeCode || null;
  let outScopeRunStudentNo = outScopeRow?.student?.studentNo || null;

  const studentsResponse = await requestRaw({
    path: "/api/students?page=1&pageSize=100",
    cookie: adminCookie,
  });
  if (studentsResponse.status !== 200 || studentsResponse.json?.success !== true) {
    throw new Error(`读取学生列表失败: HTTP ${studentsResponse.status}`);
  }

  const studentRows = studentsResponse.json.data?.items ?? [];

  if (!outCollegeCode) {
    const fallbackOutCollege = studentRows.find(
      (item) => item?.collegeCode && item.collegeCode !== scopeCollegeCode
    );
    outCollegeCode = fallbackOutCollege?.collegeCode || null;
  }

  if (!outScopeRunStudentNo) {
    const fallbackOutStudent = studentRows.find(
      (item) =>
        item?.collegeCode &&
        outCollegeCode &&
        item.collegeCode === outCollegeCode &&
        item.studentNo !== inScopeStudentNo
    );
    outScopeRunStudentNo = fallbackOutStudent?.studentNo || null;
  }

  const candidateOutTxnStudents = [
    outScopeRunStudentNo,
    ...studentRows
      .filter((item) => item?.collegeCode && item.collegeCode !== scopeCollegeCode)
      .map((item) => item.studentNo)
      .filter(Boolean),
  ].filter((item, index, arr) => Boolean(item) && arr.indexOf(item) === index);

  let outScopeTxnStudentNo = null;
  for (const studentNo of candidateOutTxnStudents.slice(0, 20)) {
    const txResponse = await requestRaw({
      path: `/api/card-transactions?page=1&pageSize=1&studentNo=${encodeURIComponent(studentNo)}`,
      cookie: adminCookie,
    });
    if (txResponse.status !== 200 || txResponse.json?.success !== true) {
      continue;
    }
    const total = txResponse.json.data?.paging?.total ?? 0;
    if (typeof total === "number" && total > 0) {
      outScopeTxnStudentNo = studentNo;
      break;
    }
  }

  return {
    latestRunId,
    oldRunId,
    scopeCollegeCode,
    outCollegeCode,
    inScopeStudentNo,
    outScopeRunStudentNo,
    outScopeTxnStudentNo,
    taskTemplate: {
      ruleId,
      startDate,
      endDate,
    },
  };
}

function createTaskPayload(context, roleLabel) {
  return {
    taskName: `角色矩阵-${roleLabel}-${nowTag()}`,
    ruleId: context.taskTemplate.ruleId,
    startDate: context.taskTemplate.startDate,
    endDate: context.taskTemplate.endDate,
    studentScopeType: "ALL",
    createdBy: `role-matrix-${roleLabel}`,
  };
}

async function runInternalChecks(input) {
  const { actor, context, summary, createdTaskIds } = input;
  const role = actor.role;

  const expectedCounselorStatus = role === "COLLEGE_ADMIN" ? [403] : [200];
  const expectedAdminRolesStatus =
    role === "ADMIN" || role === "DEMO_OPERATOR" ? [200] : [403];
  const expectedTaskRunWriteProbeStatus = role === "COLLEGE_ADMIN" ? [403] : [404];

  const runsResponse = await requestRaw({
    path: "/api/stat/runs?page=1&pageSize=20",
    cookie: actor.cookie,
  });
  recordCheck(summary, {
    role,
    id: "internal.runs.list.status",
    pass: runsResponse.status === 200,
    expected: 200,
    actual: runsResponse.status,
    detail: "站内批次列表读取",
  });

  const studentsResponse = await requestRaw({
    path: "/api/students?page=1&pageSize=40",
    cookie: actor.cookie,
  });
  recordCheck(summary, {
    role,
    id: "internal.students.list.status",
    pass: studentsResponse.status === 200,
    expected: 200,
    actual: studentsResponse.status,
    detail: "站内学生列表读取",
  });

  const cardTxnResponse = await requestRaw({
    path: "/api/card-transactions?page=1&pageSize=40",
    cookie: actor.cookie,
  });
  recordCheck(summary, {
    role,
    id: "internal.card-transactions.list.status",
    pass: cardTxnResponse.status === 200,
    expected: 200,
    actual: cardTxnResponse.status,
    detail: "站内消费列表读取",
  });

  const counselorResponse = await requestRaw({
    path: "/api/counselor-classes?page=1&pageSize=20",
    cookie: actor.cookie,
  });
  recordCheck(summary, {
    role,
    id: "internal.counselor.list.status",
    pass: expectedCounselorStatus.includes(counselorResponse.status),
    expected: expectedCounselorStatus.join("/"),
    actual: counselorResponse.status,
    detail: "辅导员带班访问控制",
  });

  const adminRolesResponse = await requestRaw({
    path: "/api/admin/roles",
    cookie: actor.cookie,
  });
  recordCheck(summary, {
    role,
    id: "internal.admin.roles.read.status",
    pass: expectedAdminRolesStatus.includes(adminRolesResponse.status),
    expected: expectedAdminRolesStatus.join("/"),
    actual: adminRolesResponse.status,
    detail: "系统配置读取权限",
  });

  const taskRunWriteProbeResponse = await requestRaw({
    path: "/api/stat/tasks/999999999999999/run",
    method: "POST",
    cookie: actor.cookie,
    body: {},
  });
  recordCheck(summary, {
    role,
    id: "internal.tasks.run.write-probe.status",
    pass: expectedTaskRunWriteProbeStatus.includes(taskRunWriteProbeResponse.status),
    expected: expectedTaskRunWriteProbeStatus.join("/"),
    actual: taskRunWriteProbeResponse.status,
    detail: "任务执行写权限探针（不存在 taskId）",
  });

  const overviewResponse = await requestRaw({
    path: "/api/dashboard/overview",
    cookie: actor.cookie,
  });
  recordCheck(summary, {
    role,
    id: "internal.dashboard.overview.status",
    pass: overviewResponse.status === 200,
    expected: 200,
    actual: overviewResponse.status,
    detail: "首页总览接口读取",
  });

  const overviewData = extractEnvelopeData(overviewResponse);
  const overviewScale = overviewData?.scale || null;
  const overviewQuickDownloads = overviewData?.quickDownloads || null;
  const overviewLatestCandidates = overviewData?.latestRunCandidates || null;

  recordCheck(summary, {
    role,
    id: "internal.dashboard.overview.scale.schema",
    pass:
      Boolean(overviewScale) &&
      typeof overviewScale.studentTotal === "number" &&
      typeof overviewScale.latestCandidateTotal === "number" &&
      typeof overviewScale.transactionTotal === "number" &&
      !Object.prototype.hasOwnProperty.call(overviewScale, "counselorDistinctTotal") &&
      !Object.prototype.hasOwnProperty.call(overviewScale, "counselorRelationTotal"),
    expected:
      "{studentTotal:number, latestCandidateTotal:number, transactionTotal:number, no counselor fields}",
    actual: overviewScale ? JSON.stringify(overviewScale).slice(0, 260) : "null",
    detail: "首页总览首行指标 schema（已移除辅导员指标）",
  });

  recordCheck(summary, {
    role,
    id: "internal.dashboard.overview.latest-candidates.schema",
    pass:
      Boolean(overviewLatestCandidates) &&
      typeof overviewLatestCandidates.total === "number" &&
      Array.isArray(overviewLatestCandidates.items),
    expected: "{total:number, items:array}",
    actual: overviewLatestCandidates
      ? `total=${overviewLatestCandidates.total}, items=${overviewLatestCandidates.items.length}`
      : "null",
    detail: "首页总览最新匹配学生列表 schema",
  });

  if (role === "SCHOOL_ADMIN") {
    const createTaskResponse = await requestRaw({
      path: "/api/stat/tasks",
      method: "POST",
      cookie: actor.cookie,
      body: createTaskPayload(context, "school"),
    });
    recordCheck(summary, {
      role,
      id: "internal.tasks.create.school.status",
      pass: createTaskResponse.status === 201,
      expected: 201,
      actual: createTaskResponse.status,
      detail: "校级管理员创建任务",
    });

    const createdTaskId = normalizeId(extractEnvelopeData(createTaskResponse)?.id);
    if (createdTaskId) {
      createdTaskIds.push(createdTaskId);

      const patchResponse = await requestRaw({
        path: `/api/stat/tasks/${createdTaskId}`,
        method: "PATCH",
        cookie: actor.cookie,
        body: {
          taskName: `角色矩阵-校级管理员-改名-${nowTag()}`,
        },
      });
      recordCheck(summary, {
        role,
        id: "internal.tasks.update.school.status",
        pass: patchResponse.status === 200,
        expected: 200,
        actual: patchResponse.status,
        detail: "校级管理员编辑任务",
      });

      const deleteResponse = await requestRaw({
        path: `/api/stat/tasks/${createdTaskId}`,
        method: "DELETE",
        cookie: actor.cookie,
      });
      recordCheck(summary, {
        role,
        id: "internal.tasks.delete.school.status",
        pass: deleteResponse.status === 200,
        expected: 200,
        actual: deleteResponse.status,
        detail: "校级管理员删除任务",
      });
    }
  }

  if (role === "COLLEGE_ADMIN") {
    const createTaskDeniedResponse = await requestRaw({
      path: "/api/stat/tasks",
      method: "POST",
      cookie: actor.cookie,
      body: createTaskPayload(context, "college"),
    });
    recordCheck(summary, {
      role,
      id: "internal.tasks.create.college.status",
      pass: createTaskDeniedResponse.status === 403,
      expected: 403,
      actual: createTaskDeniedResponse.status,
      detail: "学院管理员任务写入应被拒绝",
    });

    const runsData = extractEnvelopeData(runsResponse);
    const runItems = runsData?.items ?? [];
    recordCheck(summary, {
      role,
      id: "internal.runs.list.college.latest-only",
      pass:
        runItems.length <= 1 &&
        (runItems.length === 0 || normalizeId(runItems[0]?.id) === context.latestRunId),
      expected: `<=1条，且仅 latest=${context.latestRunId}`,
      actual: runItems.map((item) => normalizeId(item?.id)).join(",") || "",
      detail: "学院管理员仅可见最新 SUCCESS 批次",
    });

    const overviewRunId = normalizeId(overviewData?.latestRun?.id);
    recordCheck(summary, {
      role,
      id: "internal.dashboard.overview.college.latest-run-scope",
      pass:
        overviewResponse.status === 200 &&
        (overviewRunId === null || overviewRunId === context.latestRunId),
      expected: context.latestRunId,
      actual: overviewRunId,
      detail: "学院管理员总览仅锚定最新 SUCCESS 批次",
    });

    const overviewItems = overviewLatestCandidates?.items ?? [];
    const overviewAllInScope = overviewItems.every(
      (item) => item?.student?.collegeCode === context.scopeCollegeCode
    );
    recordCheck(summary, {
      role,
      id: "internal.dashboard.overview.college.candidates.in-scope",
      pass: overviewAllInScope,
      expected: context.scopeCollegeCode,
      actual: Array.from(
        new Set(overviewItems.map((item) => item?.student?.collegeCode || ""))
      ).join(","),
      detail: "学院管理员总览候选列表仅本学院",
    });

    recordCheck(summary, {
      role,
      id: "internal.dashboard.overview.college.candidates.total-parity",
      pass:
        typeof overviewScale?.latestCandidateTotal === "number" &&
        overviewScale.latestCandidateTotal >= overviewItems.length,
      expected: "latestCandidateTotal >= latestRunCandidates.items.length",
      actual: `latestCandidateTotal=${overviewScale?.latestCandidateTotal}, items=${overviewItems.length}`,
      detail: "学院管理员总览候选人数与列表规模一致",
    });

    const candidateDownloadRunId = normalizeId(
      overviewQuickDownloads?.latestCandidateExportRun?.id
    );
    recordCheck(summary, {
      role,
      id: "internal.dashboard.overview.college.quick-download.scope",
      pass:
        candidateDownloadRunId === null ||
        (candidateDownloadRunId === context.latestRunId &&
          typeof overviewScale?.latestCandidateTotal === "number" &&
          overviewScale.latestCandidateTotal > 0),
      expected: "null or latestRunId with scoped candidates",
      actual: candidateDownloadRunId,
      detail: "学院管理员快捷下载仅指向当前可见批次",
    });

    const latestRunResponse = await requestRaw({
      path: `/api/stat/runs/${context.latestRunId}`,
      cookie: actor.cookie,
    });
    recordCheck(summary, {
      role,
      id: "internal.runs.detail.college.latest.status",
      pass: latestRunResponse.status === 200,
      expected: 200,
      actual: latestRunResponse.status,
      detail: "学院管理员可看最新 SUCCESS 批次详情",
    });

    if (context.oldRunId) {
      const oldRunResponse = await requestRaw({
        path: `/api/stat/runs/${context.oldRunId}`,
        cookie: actor.cookie,
      });
      recordCheck(summary, {
        role,
        id: "internal.runs.detail.college.old.status",
        pass: oldRunResponse.status === 404,
        expected: 404,
        actual: oldRunResponse.status,
        detail: "学院管理员访问旧批次应 404",
      });
    } else {
      recordSkip(summary, {
        role,
        id: "internal.runs.detail.college.old.status",
        detail: "当前数据仅 1 条 SUCCESS 批次，跳过旧批次 404 校验",
      });
    }

    const latestResultsResponse = await requestRaw({
      path: `/api/stat/runs/${context.latestRunId}/results?page=1&pageSize=80`,
      cookie: actor.cookie,
    });
    recordCheck(summary, {
      role,
      id: "internal.run-results.college.status",
      pass: latestResultsResponse.status === 200,
      expected: 200,
      actual: latestResultsResponse.status,
      detail: "学院管理员读取本学院批次结果",
    });

    const latestResultItems = extractEnvelopeData(latestResultsResponse)?.items ?? [];
    const allInScope = latestResultItems.every(
      (item) => item?.student?.collegeCode === context.scopeCollegeCode
    );
    recordCheck(summary, {
      role,
      id: "internal.run-results.college.in-scope",
      pass: allInScope,
      expected: context.scopeCollegeCode,
      actual: Array.from(
        new Set(latestResultItems.map((item) => item?.student?.collegeCode || ""))
      ).join(","),
      detail: "学院管理员批次结果仅本学院",
    });

    const studentItems = extractEnvelopeData(studentsResponse)?.items ?? [];
    const studentsInScope = studentItems.every(
      (item) => item?.collegeCode === context.scopeCollegeCode
    );
    recordCheck(summary, {
      role,
      id: "internal.students.college.in-scope",
      pass: studentsInScope,
      expected: context.scopeCollegeCode,
      actual: Array.from(new Set(studentItems.map((item) => item?.collegeCode || ""))).join(","),
      detail: "学院管理员学生列表仅本学院",
    });

    if (context.outCollegeCode) {
      const outCollegeStudentsResponse = await requestRaw({
        path: `/api/students?page=1&pageSize=20&collegeCode=${encodeURIComponent(context.outCollegeCode)}`,
        cookie: actor.cookie,
      });
      const outCollegeStudents = extractEnvelopeData(outCollegeStudentsResponse)?.items ?? [];
      recordCheck(summary, {
        role,
        id: "internal.students.college.out-scope-empty",
        pass: outCollegeStudentsResponse.status === 200 && outCollegeStudents.length === 0,
        expected: "200 + 空列表",
        actual: `${outCollegeStudentsResponse.status} + ${outCollegeStudents.length}`,
        detail: "学院管理员查询非绑定学院应返回空列表",
      });
    } else {
      recordSkip(summary, {
        role,
        id: "internal.students.college.out-scope-empty",
        detail: "未能定位第二学院编码，跳过非绑定学院空列表校验",
      });
    }

    if (context.outScopeTxnStudentNo) {
      const outStudentTxnResponse = await requestRaw({
        path: `/api/card-transactions?page=1&pageSize=20&studentNo=${encodeURIComponent(context.outScopeTxnStudentNo)}`,
        cookie: actor.cookie,
      });
      const outStudentTxnItems = extractEnvelopeData(outStudentTxnResponse)?.items ?? [];
      recordCheck(summary, {
        role,
        id: "internal.card-transactions.college.out-scope-student-empty",
        pass: outStudentTxnResponse.status === 200 && outStudentTxnItems.length === 0,
        expected: "200 + 空列表",
        actual: `${outStudentTxnResponse.status} + ${outStudentTxnItems.length}`,
        detail: "学院管理员查询非本学院学生消费应为空",
      });
    } else {
      recordSkip(summary, {
        role,
        id: "internal.card-transactions.college.out-scope-student-empty",
        detail: "未能找到具备消费数据的非本学院学号，跳过此校验",
      });
    }

    if (context.inScopeStudentNo) {
      const inScopeTrendResponse = await requestRaw({
        path: `/api/stat/runs/${context.latestRunId}/students/${encodeURIComponent(
          context.inScopeStudentNo
        )}/trend`,
        cookie: actor.cookie,
      });
      recordCheck(summary, {
        role,
        id: "internal.student-trend.college.in-scope.status",
        pass: inScopeTrendResponse.status === 200,
        expected: 200,
        actual: inScopeTrendResponse.status,
        detail: "学院管理员可查看本学院学生趋势",
      });
    }

    if (context.outScopeRunStudentNo) {
      const outScopeTrendResponse = await requestRaw({
        path: `/api/stat/runs/${context.latestRunId}/students/${encodeURIComponent(
          context.outScopeRunStudentNo
        )}/trend`,
        cookie: actor.cookie,
      });
      recordCheck(summary, {
        role,
        id: "internal.student-trend.college.out-scope.status",
        pass: outScopeTrendResponse.status === 404,
        expected: 404,
        actual: outScopeTrendResponse.status,
        detail: "学院管理员查看非本学院学生趋势应 404",
      });
    } else {
      recordSkip(summary, {
        role,
        id: "internal.student-trend.college.out-scope.status",
        detail: "最新批次结果中未找到异学院学生，跳过趋势越权校验",
      });
    }
  }

  if (role === "SCHOOL_ADMIN") {
    if (context.oldRunId) {
      const oldRunResponse = await requestRaw({
        path: `/api/stat/runs/${context.oldRunId}`,
        cookie: actor.cookie,
      });
      recordCheck(summary, {
        role,
        id: "internal.runs.detail.school.old.status",
        pass: oldRunResponse.status === 200,
        expected: 200,
        actual: oldRunResponse.status,
        detail: "校级管理员可查看历史 SUCCESS 批次",
      });
    } else {
      recordSkip(summary, {
        role,
        id: "internal.runs.detail.school.old.status",
        detail: "当前数据仅 1 条 SUCCESS 批次，跳过历史批次可见性校验",
      });
    }
  }

  return {
    internalRunsResponse: runsResponse,
    internalCounselorResponse: counselorResponse,
    internalStudentsResponse: studentsResponse,
    internalOverviewResponse: overviewResponse,
  };
}

async function runPatChecks(input) {
  const { actor, context, summary, internalSnapshot } = input;
  const role = actor.role;

  if (role !== "SCHOOL_ADMIN" && role !== "COLLEGE_ADMIN") {
    return;
  }

  const openRunsResponse = await requestRaw({
    path: "/api/open/v1/runs?page=1&pageSize=20",
    token: actor.patToken,
  });
  recordCheck(summary, {
    role,
    id: "open.runs.list.status",
    pass: openRunsResponse.status === 200,
    expected: 200,
    actual: openRunsResponse.status,
    detail: "PAT 批次列表读取",
  });

  const internalRuns = extractEnvelopeData(internalSnapshot.internalRunsResponse)?.items ?? [];
  const openRuns = extractEnvelopeData(openRunsResponse)?.items ?? [];
  const internalRunIds = internalRuns.map((item) => normalizeId(item?.id)).filter(Boolean);
  const openRunIds = openRuns.map((item) => normalizeId(item?.id)).filter(Boolean);

  recordCheck(summary, {
    role,
    id: "open.runs.list.parity",
    pass: JSON.stringify(openRunIds) === JSON.stringify(internalRunIds),
    expected: internalRunIds.join(","),
    actual: openRunIds.join(","),
    detail: "PAT 与站内批次可见集合一致",
  });

  const openCounselorResponse = await requestRaw({
    path: "/api/open/v1/counselor-classes?page=1&pageSize=20",
    token: actor.patToken,
  });
  recordCheck(summary, {
    role,
    id: "open.counselor.status.parity",
    pass: openCounselorResponse.status === internalSnapshot.internalCounselorResponse.status,
    expected: internalSnapshot.internalCounselorResponse.status,
    actual: openCounselorResponse.status,
    detail: "PAT 与站内辅导员权限一致",
  });

  const openStudentsResponse = await requestRaw({
    path: "/api/open/v1/students?page=1&pageSize=40",
    token: actor.patToken,
  });
  recordCheck(summary, {
    role,
    id: "open.students.list.status",
    pass: openStudentsResponse.status === 200,
    expected: 200,
    actual: openStudentsResponse.status,
    detail: "PAT 学生列表读取",
  });

  const openStudentNos = (extractEnvelopeData(openStudentsResponse)?.items ?? [])
    .map((item) => item?.studentNo)
    .filter(Boolean);
  const internalStudentNos = (extractEnvelopeData(internalSnapshot.internalStudentsResponse)?.items ?? [])
    .map((item) => item?.studentNo)
    .filter(Boolean);

  recordCheck(summary, {
    role,
    id: "open.students.list.parity",
    pass: JSON.stringify(openStudentNos) === JSON.stringify(internalStudentNos),
    expected: internalStudentNos.join(","),
    actual: openStudentNos.join(","),
    detail: "PAT 与站内学生首屏结果一致",
  });

  if (role === "COLLEGE_ADMIN") {
    const openLatestRunResponse = await requestRaw({
      path: `/api/open/v1/runs/${context.latestRunId}`,
      token: actor.patToken,
    });
    recordCheck(summary, {
      role,
      id: "open.runs.detail.college.latest.status",
      pass: openLatestRunResponse.status === 200,
      expected: 200,
      actual: openLatestRunResponse.status,
      detail: "PAT 学院管理员可看最新 SUCCESS 批次",
    });

    if (context.oldRunId) {
      const openOldRunResponse = await requestRaw({
        path: `/api/open/v1/runs/${context.oldRunId}`,
        token: actor.patToken,
      });
      recordCheck(summary, {
        role,
        id: "open.runs.detail.college.old.status",
        pass: openOldRunResponse.status === 404,
        expected: 404,
        actual: openOldRunResponse.status,
        detail: "PAT 学院管理员访问旧批次应 404",
      });
    } else {
      recordSkip(summary, {
        role,
        id: "open.runs.detail.college.old.status",
        detail: "当前数据仅 1 条 SUCCESS 批次，跳过 PAT 旧批次 404 校验",
      });
    }

    const openResultsResponse = await requestRaw({
      path: `/api/open/v1/runs/${context.latestRunId}/results?page=1&pageSize=80`,
      token: actor.patToken,
    });
    const openResultItems = extractEnvelopeData(openResultsResponse)?.items ?? [];
    const openResultsInScope = openResultItems.every(
      (item) => item?.student?.collegeCode === context.scopeCollegeCode
    );

    recordCheck(summary, {
      role,
      id: "open.run-results.college.in-scope",
      pass: openResultsResponse.status === 200 && openResultsInScope,
      expected: `200 + ${context.scopeCollegeCode}`,
      actual: `${openResultsResponse.status} + ${Array.from(
        new Set(openResultItems.map((item) => item?.student?.collegeCode || ""))
      ).join(",")}`,
      detail: "PAT 学院管理员批次结果仅本学院",
    });

    if (context.outScopeTxnStudentNo) {
      const openOutTxnResponse = await requestRaw({
        path: `/api/open/v1/card-transactions?page=1&pageSize=20&studentNo=${encodeURIComponent(
          context.outScopeTxnStudentNo
        )}`,
        token: actor.patToken,
      });
      const openOutTxnItems = extractEnvelopeData(openOutTxnResponse)?.items ?? [];
      recordCheck(summary, {
        role,
        id: "open.card-transactions.college.out-scope-student-empty",
        pass: openOutTxnResponse.status === 200 && openOutTxnItems.length === 0,
        expected: "200 + 空列表",
        actual: `${openOutTxnResponse.status} + ${openOutTxnItems.length}`,
        detail: "PAT 学院管理员查询非本学院学生消费为空",
      });
    } else {
      recordSkip(summary, {
        role,
        id: "open.card-transactions.college.out-scope-student-empty",
        detail: "未能定位具备消费记录的异学院学号，跳过 PAT 消费隔离校验",
      });
    }
  }
}

async function main() {
  const summary = {
    startedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    total: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    details: [],
  };

  const createdUserIds = [];
  const createdTokenIds = [];
  const createdTaskIds = [];

  let adminCookie = null;

  try {
    adminCookie = await login(ADMIN_EMAIL, ADMIN_PASSWORD);

    const adminUser = await prisma.user.findUnique({
      where: {
        email: ADMIN_EMAIL,
      },
      select: {
        id: true,
      },
    });
    if (!adminUser?.id) {
      throw new Error(`未找到管理员用户: ${ADMIN_EMAIL}`);
    }

    const fixtureContext = await prepareFixtureContext(adminCookie);

    const suffix = nowTag();
    const demoUser = await createTempUser(adminCookie, {
      roleType: "DEMO_OPERATOR",
      name: `角色矩阵-演示运营-${suffix}`,
      email: `role-matrix-demo-${suffix}@example.com`,
    });
    createdUserIds.push(demoUser.id);

    const schoolUser = await createTempUser(adminCookie, {
      roleType: "SCHOOL_ADMIN",
      name: `角色矩阵-校级管理员-${suffix}`,
      email: `role-matrix-school-${suffix}@example.com`,
    });
    createdUserIds.push(schoolUser.id);

    const collegeUser = await createTempUser(adminCookie, {
      roleType: "COLLEGE_ADMIN",
      name: `角色矩阵-学院管理员-${suffix}`,
      email: `role-matrix-college-${suffix}@example.com`,
      collegeScopes: [fixtureContext.scopeCollegeCode],
    });
    createdUserIds.push(collegeUser.id);

    const demoCookie = await login(demoUser.email, TEMP_PASSWORD);
    const schoolCookie = await login(schoolUser.email, TEMP_PASSWORD);
    const collegeCookie = await login(collegeUser.email, TEMP_PASSWORD);

    const adminPat = await createPatToken({
      userId: adminUser.id,
      createdBy: adminUser.id,
      label: `role-matrix-admin-${suffix}`,
    });
    createdTokenIds.push(adminPat.tokenId);

    const demoPat = await createPatToken({
      userId: demoUser.id,
      createdBy: adminUser.id,
      label: `role-matrix-demo-${suffix}`,
    });
    createdTokenIds.push(demoPat.tokenId);

    const schoolPat = await createPatToken({
      userId: schoolUser.id,
      createdBy: adminUser.id,
      label: `role-matrix-school-${suffix}`,
    });
    createdTokenIds.push(schoolPat.tokenId);

    const collegePat = await createPatToken({
      userId: collegeUser.id,
      createdBy: adminUser.id,
      label: `role-matrix-college-${suffix}`,
    });
    createdTokenIds.push(collegePat.tokenId);

    const actors = [
      {
        role: "ADMIN",
        userId: adminUser.id,
        cookie: adminCookie,
        patToken: adminPat.token,
      },
      {
        role: "DEMO_OPERATOR",
        userId: demoUser.id,
        cookie: demoCookie,
        patToken: demoPat.token,
      },
      {
        role: "SCHOOL_ADMIN",
        userId: schoolUser.id,
        cookie: schoolCookie,
        patToken: schoolPat.token,
      },
      {
        role: "COLLEGE_ADMIN",
        userId: collegeUser.id,
        cookie: collegeCookie,
        patToken: collegePat.token,
      },
    ];

    const internalSnapshots = new Map();

    for (const actor of actors) {
      const snapshot = await runInternalChecks({
        actor,
        context: fixtureContext,
        summary,
        createdTaskIds,
      });
      internalSnapshots.set(actor.role, snapshot);
    }

    for (const actor of actors) {
      const snapshot = internalSnapshots.get(actor.role);
      if (!snapshot) {
        continue;
      }
      await runPatChecks({
        actor,
        context: fixtureContext,
        summary,
        internalSnapshot: snapshot,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    pushResult(summary, {
      role: "SYSTEM",
      id: "fatal",
      pass: false,
      skipped: false,
      expected: "脚本可完整执行",
      actual: "异常中断",
      detail: message,
    });
  } finally {
    if (!KEEP_FIXTURES) {
      for (const taskId of createdTaskIds) {
        try {
          await prisma.statTask.delete({
            where: {
              id: BigInt(taskId),
            },
          });
        } catch {}
      }

      if (createdTokenIds.length > 0) {
        try {
          await prisma.apiAccessToken.deleteMany({
            where: {
              id: {
                in: createdTokenIds,
              },
            },
          });
        } catch {}
      }

      if (adminCookie) {
        for (const userId of createdUserIds) {
          try {
            await deleteTempUser(adminCookie, userId);
          } catch {}
        }
      }
    }

    await prisma.$disconnect();
  }

  summary.finishedAt = new Date().toISOString();
  summary.keepFixtures = KEEP_FIXTURES;

  console.log(JSON.stringify(summary, null, 2));

  if (summary.failed > 0) {
    process.exitCode = 1;
  }
}

main();
