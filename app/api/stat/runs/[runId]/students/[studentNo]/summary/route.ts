import { LlmUsageTriggerSource, Prisma } from "@prisma/client";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest } from "@/lib/authz";
import {
  isStudentVisibleToScope,
  resolveScopedRunAccess,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import {
  generateRunStudentSummary,
  readRunStudentSummaryCache,
} from "@/lib/run-student-summary";
import { fail, ok, parseBigIntParam } from "@/lib/stat/http";

type RouteContext = {
  params: Promise<{ runId: string; studentNo: string }>;
};

const summaryGenerateSchema = z.object({
  force: z.boolean().optional(),
});

function buildGenerateErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "";

  if (/^请先/.test(message) || /无法解密/.test(message)) {
    return message;
  }

  if (/401|403|unauthor/i.test(message)) {
    return "模型调用失败，请检查 API Key 权限。";
  }
  if (/404/i.test(message)) {
    return "模型调用失败，请检查模型 ID 或网关地址。";
  }
  if (/timeout|timed out|network|fetch/i.test(message)) {
    return "模型调用超时或网络不可达，请稍后重试。";
  }

  return "模型调用失败，请稍后重试。";
}

function isModelUnavailableError(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2021" || error.code === "P2022";
  }

  if (!(error instanceof Error)) {
    return false;
  }

  return /findUnique|statRunStudentSummary|llmModelConfig|llmUsageLog|请先配置 API 地址|请先配置 API Key|请先在模型配置中选择模型|无法解密/i.test(
    error.message
  );
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    const scope = resolveViewerAccessScope(viewer);

    const { runId, studentNo } = await context.params;
    const parsedRunId = parseBigIntParam(runId, "runId");
    const scopedRunAccess = await resolveScopedRunAccess({
      scope,
      requestedRunId: parsedRunId,
    });
    if (scope.isCollegeRestricted && scopedRunAccess.reason !== "OK") {
      return fail("Run not found.", 404);
    }
    const normalizedStudentNo = studentNo.trim();

    if (!normalizedStudentNo) {
      return fail("studentNo is required.", 400);
    }

    if (
      scope.isCollegeRestricted &&
      !(await isStudentVisibleToScope({
        scope,
        studentNo: normalizedStudentNo,
      }))
    ) {
      return fail("Student result not found in this run.", 404);
    }

    const cached = await readRunStudentSummaryCache({
      runId: parsedRunId,
      studentNo: normalizedStudentNo,
    });

    if (!cached) {
      return fail("Student result not found in this run.", 404);
    }

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "stat_run_student_summary",
      resourceId: `${parsedRunId.toString()}:${normalizedStudentNo}`,
      requestPayload: {
        runId: parsedRunId.toString(),
        studentNo: normalizedStudentNo,
        hasCache: Boolean(cached.summary),
      },
      request,
    });

    return ok(cached);
  } catch (error) {
    if (isModelUnavailableError(error)) {
      return fail("当前系统并未配置有效的模型。", 400);
    }
    if (error instanceof Error && error.message.includes("runId")) {
      return fail(error.message, 400);
    }
    return fail(
      error instanceof Error ? error.message : "Failed to load student summary.",
      500
    );
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    const scope = resolveViewerAccessScope(viewer);
    if (!scope.canWriteBusiness) {
      return fail("Forbidden.", 403);
    }

    const { runId, studentNo } = await context.params;
    const parsedRunId = parseBigIntParam(runId, "runId");
    const normalizedStudentNo = studentNo.trim();
    if (!normalizedStudentNo) {
      return fail("studentNo is required.", 400);
    }

    const payload = summaryGenerateSchema.parse(await request.json().catch(() => ({})));
    const force = payload.force === true;

    const generated = await generateRunStudentSummary({
      runId: parsedRunId,
      studentNo: normalizedStudentNo,
      force,
      triggerSource: LlmUsageTriggerSource.MANUAL,
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: generated.source === "cache" ? "QUERY" : "UPDATE",
      resourceType:
        generated.source === "cache"
          ? "stat_run_student_summary_cache_hit"
          : "stat_run_student_summary_generate",
      resourceId: `${parsedRunId.toString()}:${normalizedStudentNo}`,
      requestPayload: {
        runId: parsedRunId.toString(),
        studentNo: normalizedStudentNo,
        modelId: generated.modelId,
        force,
        source: generated.source,
        usage: generated.usage,
      },
      request,
    });

    return ok({
      summary: generated.summary,
      generatedAt: generated.generatedAt,
      modelId: generated.modelId,
      source: generated.source,
    });
  } catch (error) {
    if (isModelUnavailableError(error)) {
      return fail("当前系统并未配置有效的模型。", 400);
    }
    if (error instanceof z.ZodError) {
      return fail("Invalid summary payload.", 400, error.flatten());
    }
    if (error instanceof Error && error.message.includes("runId")) {
      return fail(error.message, 400);
    }
    return fail(buildGenerateErrorMessage(error), 500);
  }
}
