import { RoleCode } from "@prisma/client";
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
  isAllowedUserRoleCode,
  roleDisplayNameFromStoredCode,
} from "@/lib/simple-roles";
import { fail, ok } from "@/lib/stat/http";

type RouteContext = {
  params: Promise<{ userId: string }>;
};

const updateUserRolesSchema = z.object({
  roleCodes: z
    .array(z.nativeEnum(RoleCode))
    .length(1)
    .refine(
      (roleCodes) => roleCodes.every((roleCode) => isAllowedUserRoleCode(roleCode)),
      "Only ADMIN, DEMO_OPERATOR, SCHOOL_ADMIN and COLLEGE_ADMIN roles are allowed."
    ),
});

function getRoleDisplayName(roleCode: RoleCode) {
  return roleDisplayNameFromStoredCode(roleCode);
}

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
    const payload = updateUserRolesSchema.parse(await request.json());

    const user = await prisma.user.findUnique({
      where: {
        id: userId,
      },
      select: {
        id: true,
      },
    });

    if (!user) {
      return fail("User not found.", 404);
    }

    const roles = await prisma.$transaction(
      payload.roleCodes.map((roleCode) =>
        prisma.role.upsert({
          where: {
            code: roleCode,
          },
          update: {
            name: getRoleDisplayName(roleCode),
          },
          create: {
            code: roleCode,
            name: getRoleDisplayName(roleCode),
          },
        })
      )
    );

    await prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({
        where: {
          userId,
        },
      });

      await tx.userRole.createMany({
        data: roles.map((role) => ({
          userId,
          roleId: role.id,
        })),
      });
    });

    const updated = await prisma.user.findUnique({
      where: {
        id: userId,
      },
      include: {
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
      },
    });

    if (!updated) {
      return fail("User not found.", 404);
    }

    await writeAuditLog({
      userId: viewer.userId,
      action: "UPDATE",
      resourceType: "admin_user_roles",
      resourceId: userId,
      requestPayload: payload,
      request,
    });

    return ok({
      id: updated.id,
      name: updated.name,
      email: updated.email,
      roles: updated.userRoles.map((entry) => entry.role),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid user role payload.", 400, error.flatten());
    }

    return fail(
      error instanceof Error ? error.message : "Failed to update user roles.",
      500
    );
  }
}
