import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest } from "@/lib/authz";
import { auth } from "@/lib/auth";
import { validatePasswordPolicy } from "@/lib/password-policy";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/stat/http";

const changeOwnPasswordSchema = z.object({
  currentPassword: z.string().trim().min(1).max(256),
  newPassword: z.string().trim().min(1).max(256),
  revokeOtherSessions: z.boolean().optional(),
});

type SessionSnapshot = {
  user?: {
    id?: string;
  } | null;
  session?: {
    id?: string;
  } | null;
};

export async function PUT(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    if (!viewer.canChangePassword) {
      return fail("SSO 账号不支持修改密码。", 403);
    }

    const payload = changeOwnPasswordSchema.parse(await request.json());
    const currentPassword = payload.currentPassword.trim();
    const newPassword = payload.newPassword.trim();
    const revokeOtherSessions = payload.revokeOtherSessions ?? true;

    if (currentPassword === newPassword) {
      return fail("新密码不能与当前密码相同。", 400);
    }

    const authContext = await auth.$context;
    const minPasswordLength = Math.max(8, authContext.password.config.minPasswordLength);
    const maxPasswordLength = authContext.password.config.maxPasswordLength;

    const policyResult = validatePasswordPolicy(newPassword, {
      minLength: minPasswordLength,
      maxLength: maxPasswordLength,
      requiredCategoryCount: 3,
    });
    if (!policyResult.isValid) {
      return fail(policyResult.message, 400);
    }

    const sessionSnapshot = (await auth.api.getSession({
      headers: new Headers(request.headers),
    })) as SessionSnapshot | null;

    if (!sessionSnapshot?.user?.id || sessionSnapshot.user.id !== viewer.userId) {
      return fail("Unauthorized.", 401);
    }

    const credentialAccount = await prisma.account.findFirst({
      where: {
        userId: viewer.userId,
        providerId: "credential",
      },
      select: {
        id: true,
        password: true,
      },
    });
    if (!credentialAccount?.password) {
      return fail("当前账号未配置密码登录。", 400);
    }

    const matchesCurrentPassword = await authContext.password.verify({
      hash: credentialAccount.password,
      password: currentPassword,
    });
    if (!matchesCurrentPassword) {
      return fail("当前密码错误。", 400);
    }

    const hashedPassword = await authContext.password.hash(newPassword);

    await prisma.$transaction(async (tx) => {
      await tx.account.update({
        where: {
          id: credentialAccount.id,
        },
        data: {
          password: hashedPassword,
        },
      });

      if (revokeOtherSessions) {
        const currentSessionId = sessionSnapshot.session?.id;
        await tx.session.deleteMany({
          where: currentSessionId
            ? {
                userId: viewer.userId,
                id: {
                  not: currentSessionId,
                },
              }
            : {
                userId: viewer.userId,
              },
        });
      }
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "UPDATE",
      resourceType: "self_password_change",
      resourceId: viewer.userId,
      requestPayload: {
        revokeOtherSessions,
      },
      request,
    });

    return ok({
      userId: viewer.userId,
      revokeOtherSessions,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid password update payload.", 400, error.flatten());
    }

    return fail(
      error instanceof Error ? error.message : "Failed to change password.",
      500
    );
  }
}
