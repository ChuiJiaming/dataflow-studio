import { Prisma, RoleCode, RuleStatus } from "@prisma/client";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest, hasAnyRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { ensureActiveDefaultRule } from "@/lib/stat/default-rule";
import { fail, ok, parseBigIntParam } from "@/lib/stat/http";

const ruleConditionSchema = z.object({
  metricKey: z.string().trim().min(1).max(64),
  operator: z.enum([">=", "<=", ">", "<", "="]),
  thresholdValue: z.coerce.number(),
  logicGroup: z.enum(["AND", "OR"]).default("AND"),
});

const updateRuleSchema = z
  .object({
    name: z.string().trim().min(1).max(128).optional(),
    status: z.nativeEnum(RuleStatus).optional(),
    isDefault: z.boolean().optional(),
    conditions: z.array(ruleConditionSchema).min(1).max(20).optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.status !== undefined ||
      value.isDefault !== undefined ||
      value.conditions !== undefined,
    {
      message: "At least one field must be provided.",
    }
  );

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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ ruleId: string }> }
) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }

    if (!hasAnyRole(viewer, [RoleCode.ADMIN])) {
      return fail("Forbidden.", 403);
    }

    const { ruleId: rawRuleId } = await context.params;
    const ruleId = parseBigIntParam(rawRuleId, "ruleId");
    const payload = updateRuleSchema.parse(await request.json());

    if (payload.conditions && hasDuplicateMetricKeys(payload.conditions)) {
      return fail("Duplicate metricKey in rule conditions.", 400);
    }

    const existing = await prisma.statRule.findUnique({
      where: {
        id: ruleId,
      },
      select: {
        id: true,
        status: true,
      },
    });

    if (!existing) {
      return fail("Rule not found.", 404);
    }

    const nextStatus = payload.status ?? existing.status;
    if (payload.isDefault === true && nextStatus !== RuleStatus.ACTIVE) {
      return fail("默认规则必须是启用状态。", 400);
    }

    const updatedRule = await prisma.$transaction(async (tx) => {
      if (payload.isDefault === true) {
        await tx.statRule.updateMany({
          where: {
            isDefault: true,
            id: {
              not: ruleId,
            },
          },
          data: {
            isDefault: false,
          },
        });
      }

      if (
        payload.name !== undefined ||
        payload.status !== undefined ||
        payload.isDefault !== undefined
      ) {
        await tx.statRule.update({
          where: {
            id: ruleId,
          },
          data: {
            name: payload.name,
            status: payload.status,
            isDefault: payload.isDefault,
          },
        });
      }

      if (payload.conditions) {
        await tx.statRuleCondition.deleteMany({
          where: {
            ruleId,
          },
        });

        await tx.statRuleCondition.createMany({
          data: payload.conditions.map((condition) => ({
            ruleId,
            metricKey: condition.metricKey.trim(),
            operator: condition.operator,
            thresholdValue: condition.thresholdValue,
            logicGroup: condition.logicGroup,
          })),
        });
      }

      await ensureActiveDefaultRule(tx, ruleId);

      return tx.statRule.findUnique({
        where: {
          id: ruleId,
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

    if (!updatedRule) {
      return fail("Rule not found.", 404);
    }

    await writeAuditLog({
      userId: viewer.userId,
      action: "UPDATE",
      resourceType: "stat_rule_update",
      resourceId: updatedRule.id.toString(),
      requestPayload: payload,
      request,
    });

    return ok(updatedRule);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid rule update payload.", 400, error.flatten());
    }

    if (error instanceof Error && error.message.includes("ruleId")) {
      return fail(error.message, 400);
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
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
      error instanceof Error ? error.message : "Failed to update rule.",
      500
    );
  }
}
