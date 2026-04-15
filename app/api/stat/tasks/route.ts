import {
  RuleStatus,
  StudentScopeType,
  TaskRunMode,
  TaskStatus,
} from "@prisma/client";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest } from "@/lib/authz";
import {
  isEmptyCollegeScope,
  resolveScopedRunAccess,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import { prisma } from "@/lib/prisma";
import { fail, ok } from "@/lib/stat/http";
import { getValidTransactionDateRange } from "@/lib/stat/transaction-range";
import { asUtcDate } from "@/lib/stat/date";
import { createTaskSchema, pagingSchema } from "@/lib/stat/validation";

const listQuerySchema = pagingSchema.extend({
  runMode: z.nativeEnum(TaskRunMode).optional(),
  status: z.nativeEnum(TaskStatus).optional(),
});

function scopeLabel(input: {
  studentScopeType: StudentScopeType;
  studentScopeGrade: string | null;
}) {
  if (input.studentScopeType === StudentScopeType.GRADE) {
    return `年级：${input.studentScopeGrade || "-"}`;
  }
  return "全部学生";
}

export async function GET(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    const scope = resolveViewerAccessScope(viewer);

    const searchParams = new URL(request.url).searchParams;

    const query = listQuerySchema.parse({
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined,
      runMode: searchParams.get("runMode") ?? undefined,
      status: searchParams.get("status") ?? undefined,
    });

    if (scope.isCollegeRestricted) {
      if (isEmptyCollegeScope(scope)) {
        return ok({
          items: [],
          paging: {
            page: query.page,
            pageSize: query.pageSize,
            total: 0,
          },
        });
      }

      const scopedRunAccess = await resolveScopedRunAccess({
        scope,
      });
      if (!scopedRunAccess.visibleRunId) {
        return ok({
          items: [],
          paging: {
            page: query.page,
            pageSize: query.pageSize,
            total: 0,
          },
        });
      }

      const latestVisibleRun = await prisma.statTaskRun.findUnique({
        where: {
          id: scopedRunAccess.visibleRunId,
        },
        select: {
          taskId: true,
        },
      });
      if (!latestVisibleRun) {
        return ok({
          items: [],
          paging: {
            page: query.page,
            pageSize: query.pageSize,
            total: 0,
          },
        });
      }

      const where = {
        id: latestVisibleRun.taskId,
        runMode: query.runMode,
        status: query.status,
      };

      const [total, items] = await prisma.$transaction([
        prisma.statTask.count({ where }),
        prisma.statTask.findMany({
          where,
          include: {
            rule: {
              include: {
                conditions: true,
              },
            },
            _count: {
              select: {
                runs: true,
              },
            },
          },
          orderBy: {
            createdAt: "desc",
          },
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
      ]);

      await writeAuditLog({
        userId: viewer.userId,
        action: "QUERY",
        resourceType: "stat_tasks",
        requestPayload: query,
        request,
      });

      return ok({
        items: items.map((item) => ({
          ...item,
          studentScopeLabel: scopeLabel({
            studentScopeType: item.studentScopeType,
            studentScopeGrade: item.studentScopeGrade,
          }),
        })),
        paging: {
          page: query.page,
          pageSize: query.pageSize,
          total,
        },
      });
    }

    const where = {
      runMode: query.runMode,
      status: query.status,
    };

    const [total, items] = await prisma.$transaction([
      prisma.statTask.count({ where }),
      prisma.statTask.findMany({
        where,
        include: {
          rule: {
            include: {
              conditions: true,
            },
          },
          _count: {
            select: {
              runs: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "stat_tasks",
      requestPayload: query,
      request,
    });

    return ok({
      items: items.map((item) => ({
        ...item,
        studentScopeLabel: scopeLabel({
          studentScopeType: item.studentScopeType,
          studentScopeGrade: item.studentScopeGrade,
        }),
      })),
      paging: {
        page: query.page,
        pageSize: query.pageSize,
        total,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid query parameters.", 400, error.flatten());
    }

    return fail(
      error instanceof Error ? error.message : "Failed to list tasks.",
      500
    );
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    const scope = resolveViewerAccessScope(viewer);
    if (!scope.canWriteBusiness) {
      return fail("Forbidden.", 403);
    }

    const payload = createTaskSchema.parse(await request.json());

    const rule = await prisma.statRule.findUnique({
      where: {
        id: payload.ruleId,
      },
      select: {
        id: true,
        status: true,
      },
    });

    if (!rule) {
      return fail("Rule not found.", 404);
    }

    if (rule.status !== RuleStatus.ACTIVE) {
      return fail("当前规则已禁用，不能用于创建任务。", 400);
    }

    const txnDateRange = await getValidTransactionDateRange();
    if (!txnDateRange) {
      return fail("暂无可用原始交易数据，无法创建统计任务。", 400);
    }
    if (payload.startDate < txnDateRange.startDate) {
      return fail(
        `开始日期不能早于原始交易数据开始日期（${txnDateRange.startDate}）。`,
        400
      );
    }
    if (payload.endDate > txnDateRange.endDate) {
      return fail(
        `结束日期不能晚于原始交易数据结束日期（${txnDateRange.endDate}）。`,
        400
      );
    }

    const task = await prisma.statTask.create({
      data: {
        taskName: payload.taskName,
        ruleId: payload.ruleId,
        startDate: asUtcDate(payload.startDate),
        endDate: asUtcDate(payload.endDate),
        studentScopeType: payload.studentScopeType,
        studentScopeGrade:
          payload.studentScopeType === StudentScopeType.GRADE
            ? payload.studentScopeGrade?.trim() || null
            : null,
        runMode: TaskRunMode.MANUAL,
        scheduleCron: null,
        status: payload.status ?? TaskStatus.ENABLED,
        createdBy: payload.createdBy?.trim() || viewer.email || viewer.name,
      },
      include: {
        rule: {
          include: {
            conditions: true,
          },
        },
      },
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "CREATE",
      resourceType: "stat_task_create",
      resourceId: task.id.toString(),
      requestPayload: {
        taskName: payload.taskName,
        ruleId: payload.ruleId.toString(),
        runMode: TaskRunMode.MANUAL,
        studentScopeType: payload.studentScopeType,
        studentScopeGrade: payload.studentScopeGrade?.trim() || null,
      },
      request,
    });

    return ok(task, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid task payload.", 400, error.flatten());
    }

    return fail(
      error instanceof Error ? error.message : "Failed to create task.",
      500
    );
  }
}
