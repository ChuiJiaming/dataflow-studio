import { SummaryDimensionType } from "@prisma/client";
import { z } from "zod";

import { writeAuditLog } from "@/lib/audit";
import {
  isEmptyCollegeScope,
  resolveScopedRunAccess,
  resolveViewerAccessScope,
} from "@/lib/access-scope";
import { getApiViewerFromToken } from "@/lib/open-api-auth";
import { prisma } from "@/lib/prisma";
import { fail, ok, parseBigIntParam } from "@/lib/stat/http";

const summaryQuerySchema = z.object({
  dimensionType: z.nativeEnum(SummaryDimensionType).optional(),
});

type RouteContext = {
  params: Promise<{ runId: string }>;
};

function buildDimensionValue(input: {
  dimensionType: SummaryDimensionType;
  collegeName: string;
  majorName: string;
  grade: string;
}) {
  if (input.dimensionType === SummaryDimensionType.COLLEGE) {
    return input.collegeName?.trim() || "UNKNOWN";
  }
  if (input.dimensionType === SummaryDimensionType.MAJOR) {
    return input.majorName?.trim() || "UNKNOWN";
  }
  return input.grade?.trim() || "UNKNOWN";
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await getApiViewerFromToken(request, "runs.read");
    if (!auth.ok) {
      return fail(auth.message, auth.status);
    }
    const viewer = auth.viewer;
    const scope = resolveViewerAccessScope(viewer);

    const { runId } = await context.params;
    const parsedRunId = parseBigIntParam(runId, "runId");
    const scopedRunAccess = await resolveScopedRunAccess({
      scope,
      requestedRunId: parsedRunId,
    });
    if (scope.isCollegeRestricted && scopedRunAccess.reason !== "OK") {
      return fail("Run not found.", 404);
    }

    const searchParams = new URL(request.url).searchParams;
    const query = summaryQuerySchema.parse({
      dimensionType: searchParams.get("dimensionType") ?? undefined,
    });

    if (scope.isCollegeRestricted && isEmptyCollegeScope(scope)) {
      return ok({ items: [] });
    }

    const items = scope.isCollegeRestricted
      ? (() => {
          const dimensionTypes = query.dimensionType
            ? [query.dimensionType]
            : [
                SummaryDimensionType.COLLEGE,
                SummaryDimensionType.MAJOR,
                SummaryDimensionType.GRADE,
              ];
          return prisma.statTaskResult
            .findMany({
              where: {
                runId: parsedRunId,
                student: {
                  collegeCode: {
                    in: scope.collegeCodes,
                  },
                },
              },
              select: {
                isCandidate: true,
                student: {
                  select: {
                    collegeName: true,
                    majorName: true,
                    grade: true,
                  },
                },
              },
            })
            .then((rows) => {
              const summaryRows: Array<{
                runId: bigint;
                dimensionType: SummaryDimensionType;
                dimensionValue: string;
                candidateCount: number;
                studentCount: number;
              }> = [];

              for (const dimensionType of dimensionTypes) {
                const grouped = new Map<
                  string,
                  {
                    candidateCount: number;
                    studentCount: number;
                  }
                >();

                for (const row of rows) {
                  const dimensionValue = buildDimensionValue({
                    dimensionType,
                    collegeName: row.student.collegeName,
                    majorName: row.student.majorName,
                    grade: row.student.grade,
                  });

                  const current = grouped.get(dimensionValue) ?? {
                    candidateCount: 0,
                    studentCount: 0,
                  };
                  current.studentCount += 1;
                  if (row.isCandidate) {
                    current.candidateCount += 1;
                  }
                  grouped.set(dimensionValue, current);
                }

                for (const [dimensionValue, counts] of grouped.entries()) {
                  summaryRows.push({
                    runId: parsedRunId,
                    dimensionType,
                    dimensionValue,
                    candidateCount: counts.candidateCount,
                    studentCount: counts.studentCount,
                  });
                }
              }

              return summaryRows.sort((left, right) => {
                if (left.dimensionType !== right.dimensionType) {
                  return left.dimensionType.localeCompare(right.dimensionType);
                }
                if (right.candidateCount !== left.candidateCount) {
                  return right.candidateCount - left.candidateCount;
                }
                return left.dimensionValue.localeCompare(right.dimensionValue, "zh-Hans-CN", {
                  sensitivity: "base",
                });
              });
            });
        })()
      : prisma.statTaskSummary.findMany({
          where: {
            runId: parsedRunId,
            dimensionType: query.dimensionType,
          },
          orderBy: [{ dimensionType: "asc" }, { candidateCount: "desc" }],
        });

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "open_api_run_summaries",
      resourceId: parsedRunId.toString(),
      requestPayload: {
        authMode: viewer.authMode,
        tokenId: viewer.tokenId,
        scope: "runs.read",
        query,
      },
      request,
    });

    return ok({ items });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return fail("Invalid summaries query parameters.", 400, error.flatten());
    }

    if (error instanceof Error && error.message.includes("runId")) {
      return fail(error.message, 400);
    }

    return fail(
      error instanceof Error ? error.message : "Failed to list run summaries.",
      500
    );
  }
}
