import { Prisma } from "@prisma/client";

import { writeAuditLog } from "@/lib/audit";
import { canAdminRead, getViewerFromRequest } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/stat/http";

type UsageRow = {
  tool_name: string;
  total_hits: bigint;
  hits_7d: bigint;
  last_hit_at: Date | null;
  auto_hits: bigint;
  llm_tool_hits: bigint;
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

    const rows = await prisma.$queryRaw<UsageRow[]>(Prisma.sql`
      WITH tool_hits AS (
        SELECT
          jsonb_array_elements_text(request_payload->'toolNames') AS tool_name,
          created_at,
          CASE
            WHEN request_payload ? 'autoToolRouting'
              AND jsonb_typeof(request_payload->'autoToolRouting') = 'boolean'
            THEN (request_payload->>'autoToolRouting')::boolean
            ELSE false
          END AS auto_tool_routing
        FROM audit_logs
        WHERE resource_type = 'chat_stream'
          AND request_payload IS NOT NULL
          AND jsonb_typeof(request_payload->'toolNames') = 'array'
      )
      SELECT
        tool_name,
        COUNT(*)::bigint AS total_hits,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::bigint AS hits_7d,
        MAX(created_at) AS last_hit_at,
        COUNT(*) FILTER (WHERE auto_tool_routing = true)::bigint AS auto_hits,
        COUNT(*) FILTER (WHERE auto_tool_routing = false)::bigint AS llm_tool_hits
      FROM tool_hits
      GROUP BY tool_name
      ORDER BY total_hits DESC, tool_name ASC
    `);

    const items = rows.map((row) => ({
      toolName: row.tool_name,
      totalHits: Number(row.total_hits),
      hits7d: Number(row.hits_7d),
      lastHitAt: row.last_hit_at?.toISOString() ?? null,
      autoHits: Number(row.auto_hits),
      llmToolHits: Number(row.llm_tool_hits),
    }));

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "admin_assistant_skills_usage",
      request,
    });

    return ok({
      items,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Failed to load assistant skill usage.", 500);
  }
}
