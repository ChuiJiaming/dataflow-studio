import { redirect } from "next/navigation";

import { DashboardLayoutClient } from "@/components/dashboard-layout-client";
import type { DashboardViewer } from "@/components/dashboard-viewer-provider";
import { getViewerFromServer } from "@/lib/authz";
import { readModelConfigPublicView } from "@/lib/llm-config-store";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const viewer = await getViewerFromServer();
  if (!viewer) {
    redirect("/login");
  }

  const dashboardViewer: DashboardViewer = {
    userId: viewer.userId,
    name: viewer.name,
    email: viewer.email,
    loginType: viewer.loginType,
    stableId: viewer.stableId,
    departmentCode: viewer.departmentCode,
    departmentName: viewer.departmentName,
    identityType: viewer.identityType,
    identityName: viewer.identityName,
    canChangePassword: viewer.canChangePassword,
    roleCodes: viewer.roleCodes,
    roleNames: viewer.roleNames,
    collegeScopes: viewer.collegeScopes,
  };

  const modelConfig = await readModelConfigPublicView();
  const chatEnabled = modelConfig.chatEnabled !== false;

  return (
    <DashboardLayoutClient viewer={dashboardViewer} chatEnabled={chatEnabled}>
      {children}
    </DashboardLayoutClient>
  );
}
