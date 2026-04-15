import "dotenv/config";

import { PrismaClient, RuleStatus } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

async function main() {
  const connectionString = requireEnv("DATABASE_URL");

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    log: ["warn", "error"],
  });

  try {
    await prisma.statRule.updateMany({
      data: {
        isDefault: false,
      },
    });

    const rule = await prisma.statRule.upsert({
      where: {
        name: "默认识别规则V1",
      },
      update: {
        status: RuleStatus.ACTIVE,
        isDefault: true,
      },
      create: {
        name: "默认识别规则V1",
        status: RuleStatus.ACTIVE,
        isDefault: true,
        createdBy: "SYSTEM",
      },
    });

    await prisma.statRuleCondition.upsert({
      where: {
        ruleId_metricKey: {
          ruleId: rule.id,
          metricKey: "avg_monthly_txn_count",
        },
      },
      update: {
        operator: ">=",
        thresholdValue: "60.00",
        logicGroup: "AND",
      },
      create: {
        ruleId: rule.id,
        metricKey: "avg_monthly_txn_count",
        operator: ">=",
        thresholdValue: "60.00",
        logicGroup: "AND",
      },
    });

    await prisma.statRuleCondition.upsert({
      where: {
        ruleId_metricKey: {
          ruleId: rule.id,
          metricKey: "avg_daily_amount",
        },
      },
      update: {
        operator: "<=",
        thresholdValue: "25.00",
        logicGroup: "AND",
      },
      create: {
        ruleId: rule.id,
        metricKey: "avg_daily_amount",
        operator: "<=",
        thresholdValue: "25.00",
        logicGroup: "AND",
      },
    });

    console.log(`Default rule is ready, ruleId=${rule.id.toString()}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
