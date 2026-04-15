import { Prisma, RoleCode } from "@prisma/client";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  canAdminRead,
  canAdminWrite,
  DEMO_READ_ONLY_MESSAGE,
  getViewerFromRequest,
} from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import {
  roleDisplayNameFromStoredCode,
  simplifiedRoleLabel,
  toStoredRoleCode,
} from "@/lib/simple-roles";
import { fail, ok } from "@/lib/stat/http";

type RouteContext = {
  params: Promise<{ userId: string }>;
};

const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(64),
  email: z.string().trim().email().max(255),
  roleType: z.enum(["ADMIN", "DEMO_OPERATOR", "SCHOOL_ADMIN", "COLLEGE_ADMIN"]),
  collegeScopes: z.array(z.string().trim().min(1).max(32)).max(200).optional().default([]),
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

export async function PATCH(request: Request, context: RouteContext) {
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
    const payload = updateUserSchema.parse(await request.json());
    const email = payload.email.trim().toLowerCase();
    const name = payload.name.trim();
    const storedRoleCode = toStoredRoleCode(payload.roleType);
    const collegeScopes =
      payload.roleType === "COLLEGE_ADMIN"
        ? normalizeCollegeScopes(payload.collegeScopes ?? [])
        : [];

    const existing = await prisma.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        email: true,
      },
    });
    if (!existing) {
      return fail("User not found.", 404);
    }

    if (email !== existing.email) {
      const conflict = await prisma.user.findUnique({
        where: {
          email,
        },
        select: {
          id: true,
        },
      });
      if (conflict && conflict.id !== userId) {
        return fail("该邮箱已存在用户。", 409);
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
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

      const user = await tx.user.update({
        where: {
          id: userId,
        },
        data: {
          name,
          email,
        },
      });

      await tx.userRole.deleteMany({
        where: {
          userId,
        },
      });

      await tx.userRole.create({
        data: {
          userId,
          roleId: role.id,
        },
      });

      await tx.userCollegeScope.deleteMany({
        where: {
          userId,
        },
      });

      if (collegeScopes.length > 0) {
        await tx.userCollegeScope.createMany({
          data: collegeScopes.map((collegeCode) => ({
            userId,
            collegeCode,
          })),
        });
      }

      return user;
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "UPDATE",
      resourceType: "admin_user_update",
      resourceId: userId,
      requestPayload: {
        id: userId,
        roleType: payload.roleType,
        email,
        collegeScopes,
      },
      request,
    });

    return ok({
      id: updated.id,
      name: updated.name,
      email: updated.email,
      collegeScopes,
      emailVerified: updated.emailVerified,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
      roles: [
        {
          code: storedRoleCode,
          name: simplifiedRoleLabel(payload.roleType),
        },
      ],
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid user update payload.", 400, error.flatten());
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return fail("该邮箱已存在用户。", 409);
    }

    return fail(error instanceof Error ? error.message : "Failed to update user.", 500);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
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

    const target = await prisma.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
        email: true,
        userRoles: {
          select: {
            role: {
              select: {
                code: true,
              },
            },
          },
        },
      },
    });

    if (!target) {
      return fail("User not found.", 404);
    }

    const isSystemAdmin = target.userRoles.some(
      (entry) => entry.role.code === RoleCode.ADMIN
    );
    if (isSystemAdmin) {
      return fail("系统管理员不可删除。", 400);
    }

    await prisma.user.delete({
      where: {
        id: userId,
      },
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "DELETE",
      resourceType: "admin_user_delete",
      resourceId: userId,
      requestPayload: {
        id: userId,
        email: target.email,
      },
      request,
    });

    return ok({
      id: userId,
      deleted: true,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Failed to delete user.", 500);
  }
}
