import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest } from "@/lib/authz";
import { resolveViewerAccessScope } from "@/lib/access-scope";
import { prisma } from "@/lib/prisma";
import { executeTaskRun } from "@/lib/stat/engine";
import { fail, ok, parseBigIntParam } from "@/lib/stat/http";
import { triggerRunSchema } from "@/lib/stat/validation";
import { isWindowLongerThan30Days } from "@/lib/stat/window";

type RouteContext = {
  params: Promise<{ taskId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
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

    const body = triggerRunSchema.parse(await request.json().catch(() => ({})));

    const task = await prisma.statTask.findUnique({
      where: { id: parsedTaskId },
      select: {
        id: true,
        startDate: true,
        endDate: true,
      },
    });

    if (!task) {
      return fail("Task not found.", 404);
    }

    if (!isWindowLongerThan30Days(task.startDate, task.endDate)) {
      return fail("统计区间必须大于30天，当前任务不允许执行。", 400);
    }

    const run = await executeTaskRun(
      parsedTaskId,
      body.triggeredBy?.trim() || viewer.email || viewer.name
    );

    await writeAuditLog({
      userId: viewer.userId,
      action: "TASK_RUN",
      resourceType: "stat_task_run",
      resourceId: run.runId.toString(),
      requestPayload: {
        taskId: parsedTaskId.toString(),
        triggeredBy: body.triggeredBy?.trim() || viewer.email || viewer.name,
      },
      request,
    });

    return ok(run, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid run trigger payload.", 400, error.flatten());
    }

    if (error instanceof Error && error.message.includes("taskId")) {
      return fail(error.message, 400);
    }

    if (error instanceof Error && error.message === "Task not found.") {
      return fail(error.message, 404);
    }

    if (error instanceof Error && error.message === "统计区间必须大于30天。") {
      return fail(error.message, 400);
    }

    return fail(error instanceof Error ? error.message : "Failed to run task.", 500);
  }
}
