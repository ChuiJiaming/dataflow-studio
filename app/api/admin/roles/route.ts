import { RoleCode } from "@prisma/client";

import { writeAuditLog } from "@/lib/audit";
import { canAdminRead, getViewerFromRequest } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import {
  COLLEGE_ADMIN_ROLE_CODE,
  DEMO_OPERATOR_ROLE_CODE,
  SCHOOL_ADMIN_ROLE_CODE,
} from "@/lib/simple-roles";
import { fail, ok } from "@/lib/stat/http";

type RoleCatalogItem = {
  code: RoleCode;
  defaultName: string;
  description: string;
  permissions: string[];
};

const roleCatalog: RoleCatalogItem[] = [
  {
    code: RoleCode.ADMIN,
    defaultName: "系统管理员",
    description: "拥有系统内的全部管理能力。",
    permissions: ["用户管理", "密码重置", "审计查询", "业务配置管理"],
  },
  {
    code: DEMO_OPERATOR_ROLE_CODE,
    defaultName: "演示运营",
    description: "可查看管理配置与业务数据，不具备配置写入与用户管理能力。",
    permissions: ["管理配置查看", "业务数据查看", "业务写入"],
  },
  {
    code: SCHOOL_ADMIN_ROLE_CODE,
    defaultName: "校级管理员",
    description: "可管理统计任务与执行批次，不具备系统配置权限。",
    permissions: ["业务数据查看", "任务管理", "批次管理", "导出下载"],
  },
  {
    code: COLLEGE_ADMIN_ROLE_CODE,
    defaultName: "学院管理员",
    description: "仅可查看本学院数据与最新成功批次，不具备写入能力。",
    permissions: ["本学院学生查看", "本学院消费查看", "本学院最新批次查看"],
  },
];

export async function GET(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    if (!canAdminRead(viewer)) {
      return fail("Forbidden.", 403);
    }

    const existingRoles = await prisma.role.findMany({
      where: {
        code: {
          in: roleCatalog.map((item) => item.code),
        },
      },
      select: {
        code: true,
        name: true,
        _count: {
          select: {
            userRoles: true,
          },
        },
      },
    });

    const roleMap = new Map(existingRoles.map((role) => [role.code, role]));
    const items = roleCatalog.map((item) => {
      const roleInDb = roleMap.get(item.code);
      return {
        code: item.code,
        name: roleInDb?.name || item.defaultName,
        description: item.description,
        permissions: item.permissions,
        memberCount: roleInDb?._count.userRoles || 0,
      };
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "admin_roles",
      request,
    });

    return ok({ items });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Failed to list roles.", 500);
  }
}
