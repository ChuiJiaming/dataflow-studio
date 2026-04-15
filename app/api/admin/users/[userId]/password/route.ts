import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  canAdminRead,
  canAdminWrite,
  DEMO_READ_ONLY_MESSAGE,
  getViewerFromRequest,
} from "@/lib/authz";
import { auth } from "@/lib/auth";
import { validatePasswordPolicy } from "@/lib/password-policy";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/stat/http";

type RouteContext = {
  params: Promise<{ userId: string }>;
};

const resetUserPasswordSchema = z.object({
  newPassword: z.string().trim().min(1).max(256),
  revokeSessions: z.boolean().optional(),
});

export async function PUT(request: Request, context: RouteContext) {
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

    const { userId } = await context.params;
    const payload = resetUserPasswordSchema.parse(await request.json());

    const targetUser = await prisma.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        email: true,
      },
    });

    if (!targetUser) {
      return fail("User not found.", 404);
    }

    const authContext = await auth.$context;
    const minPasswordLength = Math.max(8, authContext.password.config.minPasswordLength);
    const maxPasswordLength = authContext.password.config.maxPasswordLength;
    const password = payload.newPassword.trim();

    const policyResult = validatePasswordPolicy(password, {
      minLength: minPasswordLength,
      maxLength: maxPasswordLength,
      requiredCategoryCount: 3,
    });
    if (!policyResult.isValid) {
      return fail(policyResult.message, 400);
    }

    const hashedPassword = await authContext.password.hash(password);
    const revokeSessions = payload.revokeSessions ?? true;

    await prisma.$transaction(async (tx) => {
      const credentialAccount = await tx.account.findFirst({
        where: {
          userId,
          providerId: "credential",
        },
        select: {
          id: true,
        },
      });

      if (credentialAccount) {
        await tx.account.update({
          where: {
            id: credentialAccount.id,
          },
          data: {
            password: hashedPassword,
          },
        });
      } else {
        const accountId = authContext.generateId({ model: "account" }) || crypto.randomUUID();
        await tx.account.create({
          data: {
            id: accountId,
            accountId: userId,
            providerId: "credential",
            userId,
            password: hashedPassword,
          },
        });
      }

      if (revokeSessions) {
        await tx.session.deleteMany({
          where: {
            userId,
          },
        });
      }
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "UPDATE",
      resourceType: "admin_user_password",
      resourceId: userId,
      requestPayload: {
        userId,
        userEmail: targetUser.email,
        revokeSessions,
      },
      request,
    });

    return ok({
      userId,
      revokeSessions,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid password reset payload.", 400, error.flatten());
    }

    return fail(
      error instanceof Error ? error.message : "Failed to reset user password.",
      500
    );
  }
}
