import { redirect } from "next/navigation";

import { canAdminRead, getViewerFromServer } from "@/lib/authz";
import { AssistantSkillsConsole } from "./assistant-skills-console";

export default async function DashboardAssistantSkillsPage() {
  const viewer = await getViewerFromServer();
  if (!viewer || !canAdminRead(viewer)) {
    redirect("/dashboard/overview");
  }

  return <AssistantSkillsConsole />;
}
