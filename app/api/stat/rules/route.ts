import { RoleCode, RuleStatus } from "@prisma/client";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest, hasAnyRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { ensureActiveDefaultRule } from "@/lib/stat/default-rule";
import { fail, ok } from "@/lib/stat/http";

const ruleQuerySchema = z.object({
  status: z.nativeEnum(RuleStatus).optional(),
});

const ruleConditionSchema = z.object({
  metricKey: z.string().trim().min(1).max(64),
  operator: z.enum([">=", "<=", ">", "<", "="]),
  thresholdValue: z.coerce.number(),
  logicGroup: z.enum(["AND", "OR"]).default("AND"),
});

const createRuleSchema = z.object({
  name: z.string().trim().min(1).max(128),
  status: z.nativeEnum(RuleStatus).optional(),
  isDefault: z.boolean().optional(),
  createdBy: z.string().trim().min(1).max(64).optional(),
  conditions: z.array(ruleConditionSchema).min(1).max(20),
});

function hasDuplicateMetricKeys(conditions: Array<{ metricKey: string }>) {
  const set = new Set<string>();
  for (const condition of conditions) {
    const key = condition.metricKey.trim();
    if (set.has(key)) {
      return true;
    }
    set.add(key);
  }
  return false;
}

export async function GET(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }

    const searchParams = new URL(request.url).searchParams;
    const query = ruleQuerySchema.parse({
      status: searchParams.get("status") ?? undefined,
    });

    const items = await prisma.statRule.findMany({
      where: {
        status: query.status,
      },
      include: {
        conditions: {
          orderBy: {
            id: "asc",
          },
        },
      },
      orderBy: [
        {
          isDefault: "desc",
        },
        {
          createdAt: "desc",
        },
      ],
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "stat_rules",
      requestPayload: query,
      request,
    });

    return ok({ items });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid rule query parameters.", 400, error.flatten());
    }

    return fail(error instanceof Error ? error.message : "Failed to list rules.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }

    if (!hasAnyRole(viewer, [RoleCode.ADMIN])) {
      return fail("Forbidden.", 403);
    }

    const payload = createRuleSchema.parse(await request.json());
    if (hasDuplicateMetricKeys(payload.conditions)) {
      return fail("Duplicate metricKey in rule conditions.", 400);
    }

    const nextStatus = payload.status ?? RuleStatus.ACTIVE;
    if (payload.isDefault && nextStatus !== RuleStatus.ACTIVE) {
      return fail("默认规则必须是启用状态。", 400);
    }

    const rule = await prisma.$transaction(async (tx) => {
      if (payload.isDefault) {
        await tx.statRule.updateMany({
          where: {
            isDefault: true,
          },
          data: {
            isDefault: false,
          },
        });
      }

      const createdRule = await tx.statRule.create({
        data: {
          name: payload.name,
          status: nextStatus,
          isDefault: payload.isDefault ?? false,
          createdBy: payload.createdBy?.trim() || viewer.email || viewer.name,
          conditions: {
            create: payload.conditions.map((condition) => ({
              metricKey: condition.metricKey.trim(),
              operator: condition.operator,
              thresholdValue: condition.thresholdValue,
              logicGroup: condition.logicGroup,
            })),
          },
        },
        select: {
          id: true,
        },
      });

      await ensureActiveDefaultRule(tx, createdRule.id);

      return tx.statRule.findUnique({
        where: {
          id: createdRule.id,
        },
        include: {
          conditions: {
            orderBy: {
              id: "asc",
            },
          },
        },
      });
    });

    if (!rule) {
      return fail("Failed to create rule.", 500);
    }

    await writeAuditLog({
      userId: viewer.userId,
      action: "CREATE",
      resourceType: "stat_rule_create",
      resourceId: rule.id.toString(),
      requestPayload: payload,
      request,
    });

    return ok(rule, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid rule payload.", 400, error.flatten());
    }

    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      return fail("Rule name already exists.", 409);
    }

    if (
      error instanceof Error &&
      error.message.includes("至少需要 1 条启用规则")
    ) {
      return fail(error.message, 400);
    }

    return fail(
      error instanceof Error ? error.message : "Failed to create rule.",
      500
    );
  }
}
