import path from "node:path";

import { ExportStatus, RoleCode } from "@prisma/client";

import { writeAuditLog } from "@/lib/audit";
import { resolveScopedRunAccess, resolveViewerAccessScope } from "@/lib/access-scope";
import { readExportFile } from "@/lib/export";
import { getViewerFromRequest, hasAnyRole } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { fail, parseBigIntParam } from "@/lib/stat/http";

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

    if (job.status !== ExportStatus.SUCCESS || !job.filePath) {
      return fail("Export file is not ready.", 409);
    }

    const csvContent = await readExportFile(job.filePath);
    const fallbackName = `run-${job.run.runNo}-${job.exportType.toLowerCase()}.csv`;
    const fileName = path.basename(job.filePath) || fallbackName;

    await writeAuditLog({
      userId: viewer.userId,
      action: "EXPORT",
      resourceType: "export_download",
      resourceId: parsedJobId.toString(),
      request,
    });

    return new Response(csvContent, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename=\"${fileName}\"`,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("jobId")) {
      return fail(error.message, 400);
    }

    if (
      error instanceof Error &&
      (error.message.includes("ENOENT") || error.message.includes("Invalid export file path"))
    ) {
      return fail("Export file not found.", 404);
    }

    return fail(
      error instanceof Error ? error.message : "Failed to download export file.",
      500
    );
  }
}
