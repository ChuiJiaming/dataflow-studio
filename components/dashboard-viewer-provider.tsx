"use client";

import { createContext, useContext } from "react";

export type DashboardViewer = {
  userId: string;
  name: string;
  email: string;
  loginType: "LOCAL" | "SSO" | "MIXED";
  stableId: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  identityType: string | null;
  identityName: string | null;
  canChangePassword: boolean;
  roleCodes: string[];
  roleNames: string[];
  collegeScopes: string[];
};

const DashboardViewerContext = createContext<DashboardViewer | null>(null);

export function DashboardViewerProvider({
  viewer,
  children,
}: {
  viewer: DashboardViewer;
  children: React.ReactNode;
}) {
  return (
    <DashboardViewerContext.Provider value={viewer}>
      {children}
    </DashboardViewerContext.Provider>
  );
}

export function useDashboardViewer() {
  const viewer = useContext(DashboardViewerContext);
  if (!viewer) {
    throw new Error("useDashboardViewer must be used inside DashboardViewerProvider.");
  }
  return viewer;
}
