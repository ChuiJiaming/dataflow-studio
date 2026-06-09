import { LlmUsageCallType } from "@prisma/client";
import { Prisma } from "@prisma/client";

import { writeAuditLog } from "@/lib/audit";
import { canAdminRead, getViewerFromRequest } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/stat/http";

const BUSINESS_CALL_TYPES: LlmUsageCallType[] = [
  LlmUsageCallType.STUDENT_SUMMARY,
  LlmUsageCallType.RUN_REPORT,
  LlmUsageCallType.CHAT_ASSISTANT,
];

type AssistantAuditUsageRow = {
  total_requests: bigint;
  auto_direct_hits: bigint;
};

export async function GET(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    if (!canAdminRead(viewer)) {
      return fail("Forbidden.", 403);
    }

    const where = {
      callType: {
        in: BUSINESS_CALL_TYPES,
      },
    };

    const [totals, byModelRows, byCallTypeRows, assistantAuditUsage] = await prisma.$transaction([
      prisma.llmUsageLog.aggregate({
        where,
        _count: {
          _all: true,
        },
        _sum: {
          inputTokens: true,
          outputTokens: true,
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
        by: ["modelId"],
        where,
        orderBy: {
          modelId: "asc",
        },
        _count: {
          id: true,
        },
        _sum: {
          inputTokens: true,
          outputTokens: true,
          totalTokens: true,
        },
      }),
      prisma.llmUsageLog.groupBy({
        by: ["callType"],
        where,
        orderBy: {
          callType: "asc",
        },
        _count: {
          id: true,
        },
        _sum: {
          inputTokens: true,
          outputTokens: true,
          totalTokens: true,
        },
      }),
      prisma.$queryRaw<AssistantAuditUsageRow[]>(Prisma.sql`
        SELECT
          COUNT(*)::bigint AS total_requests,
          COUNT(*) FILTER (
            WHERE request_payload IS NOT NULL
              AND request_payload ? 'autoToolRouting'
              AND jsonb_typeof(request_payload->'autoToolRouting') = 'boolean'
              AND (request_payload->>'autoToolRouting')::boolean = true
          )::bigint AS auto_direct_hits
        FROM audit_logs
        WHERE resource_type = 'chat_stream'
      `),
    ]);

    const byModel = byModelRows
      .map((item) => {
        const count =
          typeof item._count === "object" && item._count
            ? "id" in item._count
              ? item._count.id ?? 0
              : (item._count._all ?? 0)
            : 0;
        return {
          modelId: item.modelId,
          calls: count,
          inputTokens: item._sum?.inputTokens ?? 0,
          outputTokens: item._sum?.outputTokens ?? 0,
          totalTokens: item._sum?.totalTokens ?? 0,
        };
      })
      .sort((left, right) => right.totalTokens - left.totalTokens);

    const byCallType = byCallTypeRows
      .map((item) => {
        const count =
          typeof item._count === "object" && item._count
            ? "id" in item._count
              ? item._count.id ?? 0
              : (item._count._all ?? 0)
            : 0;
        return {
          callType: item.callType,
          calls: count,
          inputTokens: item._sum?.inputTokens ?? 0,
          outputTokens: item._sum?.outputTokens ?? 0,
          totalTokens: item._sum?.totalTokens ?? 0,
        };
      })
      .sort((left, right) => left.callType.localeCompare(right.callType));

    const chatUsage = byCallType.find((item) => item.callType === LlmUsageCallType.CHAT_ASSISTANT);
    const assistantAuditRow = assistantAuditUsage[0];
    const assistantTotalRequests = assistantAuditRow ? Number(assistantAuditRow.total_requests) : 0;
    const assistantAutoDirectHits = assistantAuditRow ? Number(assistantAuditRow.auto_direct_hits) : 0;
    const assistantLlmInferenceCalls = chatUsage?.calls ?? 0;
    const assistantLlmInferenceTokens = chatUsage?.totalTokens ?? 0;
    const assistantOtherRequests = Math.max(
      0,
      assistantTotalRequests - assistantAutoDirectHits - assistantLlmInferenceCalls
    );

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "admin_model_usage",
      request,
    });

    return ok({
      totals: {
        calls: totals._count._all,
        inputTokens: totals._sum.inputTokens ?? 0,
        outputTokens: totals._sum.outputTokens ?? 0,
        totalTokens: totals._sum.totalTokens ?? 0,
        firstAt: totals._min.createdAt ?? null,
        lastAt: totals._max.createdAt ?? null,
      },
      byModel,
      byCallType,
      assistant: {
        totalRequests: assistantTotalRequests,
        autoDirectHits: assistantAutoDirectHits,
        llmInferenceCalls: assistantLlmInferenceCalls,
        llmInferenceTokens: assistantLlmInferenceTokens,
        otherRequests: assistantOtherRequests,
      },
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Failed to load model usage.", 500);
  }
}
