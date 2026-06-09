import { redirect } from "next/navigation";

import { canAdminRead, getViewerFromServer } from "@/lib/authz";
import { DashboardConsole } from "../dashboard-console";

export default async function DashboardApiPage() {
  const viewer = await getViewerFromServer();
  if (!viewer || !canAdminRead(viewer)) {
    redirect("/dashboard/overview");
  }

  return <DashboardConsole module="api" />;
}
