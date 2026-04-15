import { RoleCode } from "@prisma/client";

import { writeAuditLog } from "@/lib/audit";
import { resolveScopedRunAccess, resolveViewerAccessScope } from "@/lib/access-scope";
import { getViewerFromRequest, hasAnyRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { fail, ok, parseBigIntParam } from "@/lib/stat/http";

type RouteContext = {
  params: Promise<{ jobId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }
    const scope = resolveViewerAccessScope(viewer);

    const { jobId } = await context.params;
    const parsedJobId = parseBigIntParam(jobId, "jobId");

    const job = await prisma.exportJob.findUnique({
      where: {
        id: parsedJobId,
      },
      include: {
        run: {
          select: {
            id: true,
            runNo: true,
            task: {
              select: {
                id: true,
                taskName: true,
              },
            },
          },
        },
      },
    });

    if (!job) {
      return fail("Export job not found.", 404);
    }

    const scopedRunAccess = await resolveScopedRunAccess({
      scope,
      requestedRunId: job.run.id,
    });
    if (scope.isCollegeRestricted && scopedRunAccess.reason !== "OK") {
      return fail("Export job not found.", 404);
    }

    const isAdmin = hasAnyRole(viewer, [RoleCode.ADMIN]);
    if (!isAdmin && job.requestedBy !== viewer.email) {
      return fail("Forbidden.", 403);
    }

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "export_job",
      resourceId: parsedJobId.toString(),
      request,
    });

    return ok(job);
  } catch (error) {
    if (error instanceof Error && error.message.includes("jobId")) {
      return fail(error.message, 400);
    }

    return fail(
      error instanceof Error ? error.message : "Failed to load export job.",
      500
    );
  }
}
