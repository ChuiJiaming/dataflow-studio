import { RuleStatus } from "@prisma/client";

import { writeAuditLog } from "@/lib/audit";
import { canAdminRead, getViewerFromRequest } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { APP_TIMEZONE, VALID_TXN_TYPES } from "@/lib/stat/constants";
import { fail, ok } from "@/lib/stat/http";

export async function GET(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }

    if (!canAdminRead(viewer)) {
      return fail("Forbidden.", 403);
    }

    const preferredDefaultRule = await prisma.statRule.findFirst({
      where: {
        status: RuleStatus.ACTIVE,
        isDefault: true,
      },
      include: {
        conditions: {
          orderBy: {
            id: "asc",
          },
        },
      },
    });

    const fallbackDefaultRule =
      preferredDefaultRule ||
      (await prisma.statRule.findFirst({
        where: {
          status: RuleStatus.ACTIVE,
        },
        include: {
          conditions: {
            orderBy: {
              id: "asc",
            },
          },
        },
      }));

    const defaultRule = {
      logic: fallbackDefaultRule?.conditions[0]?.logicGroup || "AND",
      conditions:
        fallbackDefaultRule?.conditions.map(
          (condition) =>
            `${condition.metricKey} ${condition.operator} ${condition.thresholdValue.toString()}`
        ) || [],
    };

    const config = {
      appTimezone: APP_TIMEZONE,
      validTxnTypes: [...VALID_TXN_TYPES],
      defaultRule,
      runtime: {
        nodeVersion: process.version,
        appEnv: process.env.NODE_ENV || "development",
      },
      auth: {
        betterAuthUrl: process.env.BETTER_AUTH_URL || null,
      },
    };

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "system_config",
      request,
    });

    return ok(config);
  } catch (error) {
    return fail(
      error instanceof Error ? error.message : "Failed to load system config.",
      500
    );
  }
}
