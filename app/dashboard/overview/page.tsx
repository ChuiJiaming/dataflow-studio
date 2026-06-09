import { redirect } from "next/navigation";

import { getViewerFromServer } from "@/lib/authz";

import { DashboardConsole } from "../dashboard-console";

export default async function DashboardOverviewPage() {
  const viewer = await getViewerFromServer();
  if (!viewer) {
    redirect("/login");
  }

  return <DashboardConsole module="overview" />;
}
