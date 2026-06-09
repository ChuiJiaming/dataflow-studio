import { writeAuditLog } from "@/lib/audit";
import { getViewerFromRequest } from "@/lib/authz";
import { fail, ok } from "@/lib/stat/http";
import { getValidTransactionDateRange } from "@/lib/stat/transaction-range";

export async function GET(request: Request) {
  try {
    const viewer = await getViewerFromRequest(request);
    if (!viewer) {
      return fail("Unauthorized.", 401);
    }

    const dateRange = await getValidTransactionDateRange();

    await writeAuditLog({
      userId: viewer.userId,
      action: "QUERY",
      resourceType: "stat_task_date_range",
      request,
    });

    return ok({
      startDate: dateRange?.startDate ?? null,
      endDate: dateRange?.endDate ?? null,
    });
  } catch (error) {
    return fail(
      error instanceof Error ? error.message : "Failed to load task date range.",
      500
    );
  }
}
