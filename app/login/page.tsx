import { Suspense } from "react";
import { redirect } from "next/navigation";

import { getViewerFromServer } from "@/lib/authz";
import { LoginPageClient } from "./login-page-client";

function LoginPageFallback() {
  return <div className="min-h-screen bg-background" />;
}

export default async function LoginPage() {
  const viewer = await getViewerFromServer();
  if (viewer) {
    redirect("/dashboard/overview");
  }

  return (
    <Suspense fallback={<LoginPageFallback />}>
      <LoginPageClient />
    </Suspense>
  );
}
