import { TaskStatus } from "@prisma/client";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest } from "@/lib/authz";
import { resolveViewerAccessScope } from "@/lib/access-scope";
import { prisma } from "@/lib/prisma";
import { fail, ok, parseBigIntParam } from "@/lib/stat/http";

type RouteContext = {
  params: Promise<{ taskId: string }>;
};

const updateTaskSchema = z.object({
  status: z.nativeEnum(TaskStatus).optional(),
  taskName: z.string().trim().min(1).max(128).optional(),
}).refine((value) => value.status !== undefined || value.taskName !== undefined, {
  message: "At least one field is required.",
});

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    const scope = resolveViewerAccessScope(viewer);
    if (!scope.canWriteBusiness) {
      return fail("Forbidden.", 403);
    }

    const { taskId } = await context.params;
    const parsedTaskId = parseBigIntParam(taskId, "taskId");
    const payload = updateTaskSchema.parse(await request.json());

    const updateData: {
      status?: TaskStatus;
      taskName?: string;
    } = {};
    if (payload.status !== undefined) {
      updateData.status = payload.status;
    }
    if (payload.taskName !== undefined) {
      updateData.taskName = payload.taskName;
    }

    const task = await prisma.statTask.update({
      where: {
        id: parsedTaskId,
      },
      data: updateData,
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
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "UPDATE",
      resourceType: "stat_task_update",
      resourceId: task.id.toString(),
      requestPayload: payload,
      request,
    });

    return ok(task);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid task payload.", 400, error.flatten());
    }

    if (error instanceof Error && error.message.includes("taskId")) {
      return fail(error.message, 400);
    }

    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "P2025"
    ) {
      return fail("Task not found.", 404);
    }

    return fail(error instanceof Error ? error.message : "Failed to update task.", 500);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    const scope = resolveViewerAccessScope(viewer);
    if (!scope.canWriteBusiness) {
      return fail("Forbidden.", 403);
    }

    const { taskId } = await context.params;
    const parsedTaskId = parseBigIntParam(taskId, "taskId");

    const deletedTask = await prisma.$transaction(async (tx) => {
      const task = await tx.statTask.findUnique({
        where: { id: parsedTaskId },
        select: {
          id: true,
          taskName: true,
        },
      });

      if (!task) {
        throw Object.assign(new Error("Task not found."), { code: "P2025" });
      }

      const runIds = await tx.statTaskRun.findMany({
        where: { taskId: parsedTaskId },
        select: { id: true },
      });

      if (runIds.length > 0) {
        await tx.exportJob.deleteMany({
          where: {
            runId: {
              in: runIds.map((item) => item.id),
            },
          },
        });
      }

      await tx.statTask.delete({
        where: { id: parsedTaskId },
      });

      return task;
    });

    await writeAuditLog({
      userId: viewer.userId,
      action: "DELETE",
      resourceType: "stat_task_delete",
      resourceId: deletedTask.id.toString(),
      requestPayload: {
        taskId: deletedTask.id.toString(),
        taskName: deletedTask.taskName,
      },
      request,
    });

    return ok({
      id: deletedTask.id.toString(),
      taskName: deletedTask.taskName,
      deleted: true,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("taskId")) {
      return fail(error.message, 400);
    }

    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "P2025"
    ) {
      return fail("Task not found.", 404);
    }

    return fail(error instanceof Error ? error.message : "Failed to delete task.", 500);
  }
}
