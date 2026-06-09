import { Prisma, RuleStatus } from "@prisma/client";

export async function ensureActiveDefaultRule(
  tx: Prisma.TransactionClient,
  preferredRuleId?: bigint
) {
  const activeDefaultRule = await tx.statRule.findFirst({
    where: {
      status: RuleStatus.ACTIVE,
      isDefault: true,
    },
    orderBy: [
      {
        updatedAt: "desc",
      },
      {
        id: "asc",
      },
    ],
    select: {
      id: true,
    },
  });

  if (activeDefaultRule) {
    await tx.statRule.updateMany({
      where: {
        isDefault: true,
        id: {
          not: activeDefaultRule.id,
        },
      },
      data: {
        isDefault: false,
      },
    });
    return activeDefaultRule.id;
  }

  let nextDefaultRuleId: bigint | null = null;

  if (preferredRuleId !== undefined) {
    const preferredRule = await tx.statRule.findUnique({
      where: {
        id: preferredRuleId,
      },
      select: {
        id: true,
        status: true,
      },
    });

    if (preferredRule?.status === RuleStatus.ACTIVE) {
      nextDefaultRuleId = preferredRule.id;
    }
  }

  if (!nextDefaultRuleId) {
    const fallbackRule = await tx.statRule.findFirst({
      where: {
        status: RuleStatus.ACTIVE,
      },
      orderBy: [
        {
          createdAt: "asc",
        },
        {
          id: "asc",
        },
      ],
      select: {
        id: true,
      },
    });

    nextDefaultRuleId = fallbackRule?.id ?? null;
  }

  if (!nextDefaultRuleId) {
    throw new Error("至少需要 1 条启用规则，并且必须指定默认规则。");
  }

  await tx.statRule.updateMany({
    where: {
      isDefault: true,
    },
    data: {
      isDefault: false,
    },
  });

  await tx.statRule.update({
    where: {
      id: nextDefaultRuleId,
    },
    data: {
      isDefault: true,
    },
  });

  return nextDefaultRuleId;
}
