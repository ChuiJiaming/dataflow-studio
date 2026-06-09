import { redirect } from "next/navigation";

import { resolveViewerAccessScope } from "@/lib/access-scope";
import { getViewerFromServer } from "@/lib/authz";

export default async function DashboardRootPage() {
  const viewer = await getViewerFromServer();
  if (!viewer) {
    redirect("/login");
  }
  const scope = resolveViewerAccessScope(viewer);
  if (scope.isCollegeRestricted) {
    redirect("/dashboard/runs");
  }
  redirect("/dashboard/overview");
}
