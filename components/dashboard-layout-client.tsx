"use client";

import { useCallback, useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import type { PanelImperativeHandle } from "react-resizable-panels";

import { AppSidebar } from "@/components/app-sidebar";
import {
  CHAT_SPLIT_MAX_WIDTH,
  CHAT_SPLIT_MIN_WIDTH,
  ChatDockProvider,
  useChatDock,
} from "@/components/chat/chat-dock-provider";
import { GlobalChatWidget } from "@/components/chat/global-chat-widget";
import {
  DashboardViewerProvider,
  type DashboardViewer,
} from "@/components/dashboard-viewer-provider";
import { SiteHeader } from "@/components/site-header";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

function clampWidth(widthPx: number) {
  if (!Number.isFinite(widthPx)) {
    return CHAT_SPLIT_MIN_WIDTH;
  }
  return Math.max(CHAT_SPLIT_MIN_WIDTH, Math.min(CHAT_SPLIT_MAX_WIDTH, Math.round(widthPx)));
}

function DashboardWorkspace({ children }: { children: React.ReactNode }) {
  const { enabled, effectiveMode, isMobile, open, splitWidthPx, setSplitWidthPx } = useChatDock();
  const shouldSplit = enabled && !isMobile && effectiveMode === "split" && open;
  const rightPanelRef = useRef<PanelImperativeHandle | null>(null);

  useEffect(() => {
    const panel = rightPanelRef.current;
    if (!panel || isMobile) {
      return;
    }

    if (!shouldSplit) {
      panel.collapse();
      return;
    }

    panel.expand();
    panel.resize(clampWidth(splitWidthPx));
  }, [isMobile, shouldSplit, splitWidthPx]);

  const handleChatResize = useCallback(
    (panelSize: { inPixels: number }) => {
      if (!shouldSplit) {
        return;
      }

      const clamped = clampWidth(panelSize.inPixels);
      if (Math.abs(clamped - splitWidthPx) > 1) {
        setSplitWidthPx(clamped);
      }

      if (Math.abs(clamped - panelSize.inPixels) > 1 && rightPanelRef.current) {
        rightPanelRef.current.resize(clamped);
      }
    },
    [setSplitWidthPx, shouldSplit, splitWidthPx]
  );

  if (isMobile) {
    return (
      <div className="relative min-h-0 flex-1 bg-muted/30">
        {children}
        {enabled ? <GlobalChatWidget /> : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "h-[calc(100dvh-var(--header-height))] max-h-[calc(100dvh-var(--header-height))] min-h-0 flex-1 overflow-hidden bg-muted/30"
      )}
    >
      <ResizablePanelGroup orientation="horizontal" className="h-full min-h-0 bg-muted/30">
        <ResizablePanel id="main" defaultSize="100%" minSize={320}>
          <div className="main-split-scrollbar h-full min-h-0 min-w-0 overflow-y-auto bg-muted/30">
            {children}
          </div>
        </ResizablePanel>
        <ResizableHandle
          withHandle
          className={cn(!shouldSplit && "pointer-events-none opacity-0")}
        />
        <ResizablePanel
          id="chat"
          panelRef={rightPanelRef}
          defaultSize={0}
          minSize={CHAT_SPLIT_MIN_WIDTH}
          maxSize={CHAT_SPLIT_MAX_WIDTH}
          onResize={handleChatResize}
          collapsible
          collapsedSize={0}
        >
          {enabled ? (
            <div className="flex h-full min-h-0 max-h-full border-l bg-card overflow-hidden">
              <GlobalChatWidget />
            </div>
          ) : null}
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}

export function DashboardLayoutClient({
  children,
  viewer,
  chatEnabled,
}: {
  children: React.ReactNode;
  viewer: DashboardViewer;
  chatEnabled: boolean;
}) {
  return (
    <DashboardViewerProvider viewer={viewer}>
      <SidebarProvider
        style={
          {
            "--sidebar-width": "calc(var(--spacing) * 60)",
            "--header-height": "50px",
          } as CSSProperties
        }
      >
        <ChatDockProvider initialEnabled={chatEnabled}>
          <AppSidebar
            variant="sidebar"
            user={{
              name: viewer.name || "未命名用户",
              email: viewer.email || "-",
              loginType: viewer.loginType,
              stableId: viewer.stableId,
              departmentCode: viewer.departmentCode,
              departmentName: viewer.departmentName,
              identityType: viewer.identityType,
              identityName: viewer.identityName,
              canChangePassword: viewer.canChangePassword,
              roleNames: viewer.roleNames,
              roleCodes: viewer.roleCodes,
            }}
          />
          <SidebarInset className="min-h-0 overflow-hidden">
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <SiteHeader />
              <DashboardWorkspace>{children}</DashboardWorkspace>
            </div>
          </SidebarInset>
        </ChatDockProvider>
      </SidebarProvider>
    </DashboardViewerProvider>
  );
}
