import { redirect } from "next/navigation";

import { resolveViewerAccessScope } from "@/lib/access-scope";
import { getViewerFromServer } from "@/lib/authz";

import { DashboardConsole } from "../dashboard-console";

export default async function DashboardTasksPage() {
  const viewer = await getViewerFromServer();
  if (!viewer) {
    redirect("/login");
  }
  const scope = resolveViewerAccessScope(viewer);
  if (scope.isCollegeRestricted) {
    redirect("/dashboard/runs");
  }

  return <DashboardConsole module="tasks" />;
}
