import { redirect } from "next/navigation";

import { resolveViewerAccessScope } from "@/lib/access-scope";
import { getViewerFromServer } from "@/lib/authz";

import { CounselorClassesConsole } from "./counselor-classes-console";

export default async function DashboardCounselorClassesPage() {
  const viewer = await getViewerFromServer();
  if (!viewer) {
    redirect("/login");
  }
  const scope = resolveViewerAccessScope(viewer);
  if (!scope.canAccessCounselor) {
    redirect("/dashboard/runs");
  }

  return <CounselorClassesConsole />;
}
