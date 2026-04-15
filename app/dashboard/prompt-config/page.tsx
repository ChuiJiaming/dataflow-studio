import { redirect } from "next/navigation";

import { canAdminRead, getViewerFromServer } from "@/lib/authz";
import { PromptConfigConsole } from "./prompt-config-console";

export default async function DashboardPromptConfigPage() {
  const viewer = await getViewerFromServer();
  if (!viewer || !canAdminRead(viewer)) {
    redirect("/dashboard/overview");
  }

  return <PromptConfigConsole />;
}
