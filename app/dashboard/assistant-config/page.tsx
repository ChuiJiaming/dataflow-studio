import { redirect } from "next/navigation";

import { canAdminRead, getViewerFromServer } from "@/lib/authz";
import { AssistantConfigConsole } from "./assistant-config-console";

export default async function DashboardAssistantConfigPage() {
  const viewer = await getViewerFromServer();
  if (!viewer || !canAdminRead(viewer)) {
    redirect("/dashboard/overview");
  }

  return <AssistantConfigConsole />;
}
