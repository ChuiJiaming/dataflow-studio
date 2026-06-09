import { Prisma, RoleCode } from "@prisma/client";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  canAdminRead,
  canAdminWrite,
  DEMO_READ_ONLY_MESSAGE,
  getViewerFromRequest,
} from "@/lib/authz";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  roleDisplayNameFromStoredCode,
  simplifiedRoleLabel,
  toSimplifiedRoleTypeFromCodes,
  toStoredRoleCode,
} from "@/lib/simple-roles";
import { validatePasswordPolicy } from "@/lib/password-policy";
import {
  buildSsoFallbackEmail,
  readSsoAuthConfigPublicView,
} from "@/lib/sso-config-store";
import { fail, ok } from "@/lib/stat/http";
import { pagingSchema } from "@/lib/stat/validation";

const listUsersSchema = pagingSchema.extend({
  roleType: z
    .enum(["ADMIN", "DEMO_OPERATOR", "SCHOOL_ADMIN", "COLLEGE_ADMIN"])
    .optional(),
  keyword: z.string().trim().min(1).max(64).optional(),
});

const createUserSchema = z
  .object({
    loginType: z.enum(["LOCAL", "SSO"]).default("LOCAL"),
    name: z.string().trim().min(1).max(64),
    email: z.string().trim().email().max(255).optional(),
    password: z.string().trim().min(1).max(256).optional(),
    stableId: z.string().trim().min(1).max(128).optional(),
    roleType: z
      .enum(["ADMIN", "DEMO_OPERATOR", "SCHOOL_ADMIN", "COLLEGE_ADMIN"])
      .default("SCHOOL_ADMIN"),
    collegeScopes: z
      .array(z.string().trim().min(1).max(32))
      .max(200)
      .optional()
      .default([]),
  })
  .superRefine((input, context) => {
    if (input.loginType === "LOCAL") {
      if (!input.email) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "本地登录用户必须填写邮箱。",
          path: ["email"],
        });
      }
      if (!input.password) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "本地登录用户必须设置初始密码。",
          path: ["password"],
        });
      }
      return;
    }

    if (!input.stableId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "SSO 用户必须填写 Stable ID。",
        path: ["stableId"],
      });
    }
  });

function normalizeCollegeScopes(collegeScopes: string[]) {
  return Array.from(
    new Set(
      collegeScopes
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
        .map((item) => item.slice(0, 32))
    )
  );
}

export async function GET(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    if (!canAdminRead(viewer)) {
      return fail("Forbidden.", 403);
    }

    const searchParams = new URL(request.url).searchParams;
    const query = listUsersSchema.parse({
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
      roleType: searchParams.get("roleType") ?? undefined,
      keyword: searchParams.get("keyword") ?? undefined,
    });

    const where: Prisma.UserWhereInput = {
      OR: query.keyword
        ? [
            {
              name: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
            {
              email: {
                contains: query.keyword,
                mode: "insensitive" as const,
              },
            },
            {
              accounts: {
                some: {
                  providerId: "cas",
                  accountId: {
                    contains: query.keyword,
                    mode: "insensitive" as const,
                  },
                },
              },
            },
          ]
        : undefined,
    };

    if (query.roleType === "ADMIN") {
      where.userRoles = {
        some: {
          role: {
            code: RoleCode.ADMIN,
          },
        },
      };
    } else if (query.roleType === "DEMO_OPERATOR") {
      where.userRoles = {
        some: {
          role: {
            code: RoleCode.FUNDING_STAFF,
          },
        },
      };
    } else if (query.roleType === "SCHOOL_ADMIN") {
      where.userRoles = {
        some: {
          role: {
            code: {
              in: [RoleCode.SCHOOL_ADMIN, RoleCode.AUDITOR],
            },
          },
        },
      };
    } else if (query.roleType === "COLLEGE_ADMIN") {
      where.userRoles = {
        some: {
          role: {
            code: {
              in: [RoleCode.COLLEGE_ADMIN, RoleCode.COUNSELOR],
            },
          },
        },
      };
    }

    const sessionSnapshot = await auth.api.getSession({
      headers: request.headers,
    });
    const currentSessionId = sessionSnapshot?.session?.id ?? null;

    const [total, items, collegeRows] = await prisma.$transaction([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        include: {
          accounts: {
            select: {
              providerId: true,
              accountId: true,
            },
          },
          casProfile: {
            select: {
              stableId: true,
            },
          },
          userRoles: {
            include: {
              role: {
                select: {
                  code: true,
                  name: true,
                },
              },
            },
          },
          collegeScopes: {
            select: {
              collegeCode: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.student.findMany({
        distinct: ["collegeCode"],
        select: {
          collegeCode: true,
          collegeName: true,
        },
        orderBy: {
          collegeCode: "asc",
        },
      }),
    ]);

    const currentSession = currentSessionId
      ? await prisma.session.findUnique({
          where: {
            id: currentSessionId,
          },
          select: {
            id: true,
            userId: true,
            ipAddress: true,
            userAgent: true,
            updatedAt: true,
          },
        })
      : null;

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "admin_users",
      requestPayload: query,
      request,
    });

    return ok({
      items: items.map((item) => {
        const simplifiedRole = toSimplifiedRoleTypeFromCodes(
          item.userRoles.map((entry) => entry.role.code)
        );
        const storedRoleCode = toStoredRoleCode(simplifiedRole);
        const hasLocalAccount = item.accounts.some(
          (account) => account.providerId === "credential"
        );
        const casAccount = item.accounts.find(
          (account) => account.providerId === "cas"
        );
        const authMethods: Array<"local" | "sso"> = [];
        if (hasLocalAccount) {
          authMethods.push("local");
        }
        if (casAccount) {
          authMethods.push("sso");
        }

        return {
          id: item.id,
          name: item.name,
          email: item.email,
          stableId: item.casProfile?.stableId || casAccount?.accountId || null,
          collegeScopes: item.collegeScopes.map((entry) => entry.collegeCode),
          authMethods,
          emailVerified: item.emailVerified,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
          roles: [
            {
              code: storedRoleCode,
              name: simplifiedRoleLabel(simplifiedRole),
            },
          ],
        };
      }),
      viewerSession: currentSession
        ? {
            id: currentSession.id,
            userId: currentSession.userId,
            ipAddress: currentSession.ipAddress,
            userAgent: currentSession.userAgent,
            updatedAt: currentSession.updatedAt,
          }
        : null,
      facets: {
        collegeOptions: collegeRows.map((item) => ({
          collegeCode: item.collegeCode,
          collegeName: item.collegeName,
        })),
      },
      paging: {
        page: query.page,
        pageSize: query.pageSize,
        total,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid users query parameters.", 400, error.flatten());
    }

    return fail(error instanceof Error ? error.message : "Failed to list users.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    if (!canAdminRead(viewer)) {
      return fail("Forbidden.", 403);
    }
    if (!canAdminWrite(viewer)) {
      return fail(DEMO_READ_ONLY_MESSAGE, 403);
    }

    const payload = createUserSchema.parse(await request.json());
    const name = payload.name.trim();
    const loginType = payload.loginType;
    const stableId = payload.stableId?.trim() || null;
    const ssoConfig =
      loginType === "SSO" ? await readSsoAuthConfigPublicView() : null;
    const email =
      loginType === "SSO"
        ? buildSsoFallbackEmail(stableId || "", ssoConfig?.fallbackEmailDomain)
        : payload.email!.trim().toLowerCase();
    const password = loginType === "LOCAL" ? payload.password!.trim() : null;
    const storedRoleCode = toStoredRoleCode(payload.roleType);
    const collegeScopes =
      payload.roleType === "COLLEGE_ADMIN"
        ? normalizeCollegeScopes(payload.collegeScopes ?? [])
        : [];

    if (loginType === "LOCAL") {
      const existing = await prisma.user.findUnique({
        where: {
          email,
        },
        select: {
          id: true,
        },
      });
      if (existing) {
        return fail("该邮箱已存在用户。", 409);
      }
    } else if (stableId) {
      const existingCasAccount = await prisma.account.findFirst({
        where: {
          providerId: "cas",
          accountId: stableId,
        },
        select: {
          id: true,
        },
      });
      if (existingCasAccount) {
        return fail("该 Stable ID 已被预授权。", 409);
      }

      const existingPlaceholderEmail = await prisma.user.findUnique({
        where: {
          email,
        },
        select: {
          id: true,
        },
      });
      if (existingPlaceholderEmail) {
        return fail("Stable ID 与现有账号冲突，请联系管理员处理。", 409);
      }
    }

    const authContext = await auth.$context;
    const minPasswordLength = Math.max(
      8,
      authContext.password.config.minPasswordLength
    );
    const maxPasswordLength = authContext.password.config.maxPasswordLength;
    let hashedPassword: string | null = null;
    if (password !== null) {
      const policyResult = validatePasswordPolicy(password, {
        minLength: minPasswordLength,
        maxLength: maxPasswordLength,
        requiredCategoryCount: 3,
      });
      if (!policyResult.isValid) {
        return fail(policyResult.message, 400);
      }
      hashedPassword = await authContext.password.hash(password);
    }

    const createdUser = await prisma.$transaction(async (tx) => {
      const role = await tx.role.upsert({
        where: {
          code: storedRoleCode,
        },
        update: {
          name: roleDisplayNameFromStoredCode(storedRoleCode),
        },
        create: {
          code: storedRoleCode,
          name: roleDisplayNameFromStoredCode(storedRoleCode),
        },
      });

      const userId = authContext.generateId({ model: "user" }) || crypto.randomUUID();
      const accountId = authContext.generateId({ model: "account" }) || crypto.randomUUID();

      const user = await tx.user.create({
        data: {
          id: userId,
          name,
          email,
        },
      });

      await tx.account.create({
        data: {
          id: accountId,
          accountId: loginType === "SSO" ? stableId! : userId,
          providerId: loginType === "SSO" ? "cas" : "credential",
          userId: user.id,
          password: hashedPassword,
        },
      });

      if (loginType === "SSO") {
        await tx.casUserProfile.create({
          data: {
            userId: user.id,
            stableId: stableId!,
          },
        });
      }

      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: role.id,
        },
      });

      if (collegeScopes.length > 0) {
        await tx.userCollegeScope.createMany({
          data: collegeScopes.map((collegeCode) => ({
            userId: user.id,
            collegeCode,
          })),
        });
      }

      return user;
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "CREATE",
      resourceType: "admin_user_create",
      resourceId: createdUser.id,
      requestPayload: {
        id: createdUser.id,
        email: createdUser.email,
        stableId,
        loginType,
        roleType: payload.roleType,
        collegeScopes,
      },
      request,
    });

    return ok({
      id: createdUser.id,
      name: createdUser.name,
      email: createdUser.email,
      stableId,
      collegeScopes,
      authMethods: loginType === "SSO" ? ["sso"] : ["local"],
      emailVerified: createdUser.emailVerified,
      createdAt: createdUser.createdAt,
      updatedAt: createdUser.updatedAt,
      roles: [
        {
          code: storedRoleCode,
          name: simplifiedRoleLabel(payload.roleType),
        },
      ],
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid user create payload.", 400, error.flatten());
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return fail("用户唯一标识冲突，请检查邮箱或 Stable ID。", 409);
    }

    return fail(error instanceof Error ? error.message : "Failed to create user.", 500);
  }
}
