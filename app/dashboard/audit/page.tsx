import { redirect } from "next/navigation";

import { canAdminRead, getViewerFromServer } from "@/lib/authz";
import { AuditConsole } from "./audit-console";

export default async function DashboardAuditPage() {
  const viewer = await getViewerFromServer();
  if (!viewer || !canAdminRead(viewer)) {
    redirect("/dashboard/overview");
  }

  return <AuditConsole />;
}
