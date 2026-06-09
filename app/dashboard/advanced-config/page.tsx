import { redirect } from "next/navigation";

import { canAdminRead, getViewerFromServer } from "@/lib/authz";
import { AdvancedConfigConsole } from "./advanced-config-console";

export default async function DashboardAdvancedConfigPage() {
  const viewer = await getViewerFromServer();
  if (!viewer || !canAdminRead(viewer)) {
    redirect("/dashboard/overview");
  }

  return <AdvancedConfigConsole />;
}
