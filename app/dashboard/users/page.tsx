import { redirect } from "next/navigation";

import { canAdminRead, getViewerFromServer } from "@/lib/authz";
import { UsersConsole } from "./users-console";

export default async function DashboardUsersPage() {
  const viewer = await getViewerFromServer();
  if (!viewer || !canAdminRead(viewer)) {
    redirect("/dashboard/overview");
  }

  return <UsersConsole />;
}
