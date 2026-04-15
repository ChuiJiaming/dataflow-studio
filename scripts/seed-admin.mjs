import "dotenv/config";
import { PrismaClient, RoleCode } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { betterAuth } from "better-auth";
import { hashPassword } from "better-auth/crypto";
import { prismaAdapter } from "better-auth/adapters/prisma";

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

function getRoleDisplayName(roleCode) {
  switch (roleCode) {
    case RoleCode.ADMIN:
      return "系统管理员";
    case RoleCode.FUNDING_STAFF:
      return "演示运营";
    case RoleCode.SCHOOL_ADMIN:
      return "校级管理员";
    case RoleCode.COLLEGE_ADMIN:
      return "学院管理员";
    case RoleCode.COUNSELOR:
      return "学院管理员";
    case RoleCode.AUDITOR:
      return "校级管理员";
    default:
      return roleCode;
  }
}

async function main() {
  const connectionString = requireEnv("DATABASE_URL");
  const adminEmail = requireEnv("INITIAL_ADMIN_EMAIL").toLowerCase();
  const adminPassword = requireEnv("INITIAL_ADMIN_PASSWORD");
  const adminName = process.env.INITIAL_ADMIN_NAME?.trim() || "系统管理员";
  const roleInput = (process.env.INITIAL_ADMIN_ROLE || "ADMIN").trim();

  if (!(roleInput in RoleCode)) {
    throw new Error(
      `INITIAL_ADMIN_ROLE must be one of: ${Object.keys(RoleCode).join(", ")}`
    );
  }

  const adminRoleCode = RoleCode[roleInput];
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    log: ["error", "warn"],
  });

  const auth = betterAuth({
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    emailAndPassword: {
      enabled: true,
    },
  });

  try {
    let user = await prisma.user.findUnique({
      where: { email: adminEmail },
    });

    if (!user) {
      const res = await auth.api.signUpEmail({
        body: {
          name: adminName,
          email: adminEmail,
          password: adminPassword,
        },
      });

      user = await prisma.user.findUnique({
        where: { id: res.user.id },
      });
    }

    if (!user) {
      throw new Error("Failed to create or fetch admin user.");
    }

    const passwordHash = await hashPassword(adminPassword);
    const updatedAccount = await prisma.account.updateMany({
      where: {
        userId: user.id,
        password: {
          not: null,
        },
      },
      data: {
        password: passwordHash,
      },
    });

    if (updatedAccount.count === 0) {
      throw new Error(
        "Password account was not found for admin user, cannot sync password."
      );
    }

    const role = await prisma.role.upsert({
      where: { code: adminRoleCode },
      update: {
        name: getRoleDisplayName(adminRoleCode),
      },
      create: {
        code: adminRoleCode,
        name: getRoleDisplayName(adminRoleCode),
      },
    });

    await prisma.userRole.upsert({
      where: {
        userId_roleId: {
          userId: user.id,
          roleId: role.id,
        },
      },
      update: {},
      create: {
        userId: user.id,
        roleId: role.id,
      },
    });

    console.log(`Admin user is ready: ${adminEmail} (${adminRoleCode})`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
