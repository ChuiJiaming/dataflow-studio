"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { useIsMobile } from "@/hooks/use-mobile";

export type ChatDockMode = "floating" | "split";

export type ChatDockState = {
  enabled: boolean;
  mode: ChatDockMode;
  effectiveMode: ChatDockMode;
  open: boolean;
  splitWidthPx: number;
  isMobile: boolean;
  setEnabled: (enabled: boolean) => void;
  setMode: (mode: ChatDockMode) => void;
  setOpen: (open: boolean) => void;
  setSplitWidthPx: (widthPx: number) => void;
  switchToFloating: (open?: boolean) => void;
  switchToSplit: () => void;
};

const CHAT_DOCK_MODE_KEY = "chat_dock_mode";
const CHAT_DOCK_OPEN_KEY = "chat_dock_open";
const CHAT_DOCK_WIDTH_KEY = "chat_split_width_px";

const DEFAULT_MODE: ChatDockMode = "floating";
const DEFAULT_OPEN = false;
const DEFAULT_SPLIT_WIDTH = 480;

export const CHAT_SPLIT_MIN_WIDTH = 400;
export const CHAT_SPLIT_MAX_WIDTH = 600;

function clampSplitWidth(widthPx: number) {
  if (!Number.isFinite(widthPx)) {
    return DEFAULT_SPLIT_WIDTH;
  }
  return Math.max(CHAT_SPLIT_MIN_WIDTH, Math.min(CHAT_SPLIT_MAX_WIDTH, Math.round(widthPx)));
}

function readStorage() {
  if (typeof window === "undefined") {
    return {
      mode: DEFAULT_MODE as ChatDockMode,
      open: DEFAULT_OPEN,
      splitWidthPx: DEFAULT_SPLIT_WIDTH,
    };
  }

  try {
    const storedMode = window.localStorage.getItem(CHAT_DOCK_MODE_KEY);
    const storedOpen = window.localStorage.getItem(CHAT_DOCK_OPEN_KEY);
    const storedWidth = window.localStorage.getItem(CHAT_DOCK_WIDTH_KEY);

    const mode: ChatDockMode =
      storedMode === "floating" || storedMode === "split" ? storedMode : DEFAULT_MODE;
    const open = storedOpen === "true" ? true : storedOpen === "false" ? false : DEFAULT_OPEN;
    const splitWidthPx = storedWidth ? clampSplitWidth(Number(storedWidth)) : DEFAULT_SPLIT_WIDTH;

    return { mode, open, splitWidthPx };
  } catch {
    return {
      mode: DEFAULT_MODE as ChatDockMode,
      open: DEFAULT_OPEN,
      splitWidthPx: DEFAULT_SPLIT_WIDTH,
    };
  }
}

const ChatDockContext = createContext<ChatDockState | null>(null);

export function ChatDockProvider({
  children,
  initialEnabled = true,
}: {
  children: React.ReactNode;
  initialEnabled?: boolean;
}) {
  const isMobile = useIsMobile();
  const [dockState, setDockState] = useState(() => ({
    mode: DEFAULT_MODE as ChatDockMode,
    open: DEFAULT_OPEN,
    splitWidthPx: DEFAULT_SPLIT_WIDTH,
    enabled: initialEnabled,
  }));
  const { enabled, mode, open, splitWidthPx } = dockState;

  useEffect(() => {
    const stored = readStorage();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDockState((prev) => ({
      mode: prev.enabled ? stored.mode : "floating",
      open: prev.enabled ? stored.open : false,
      splitWidthPx: stored.splitWidthPx,
      enabled: prev.enabled,
    }));
  }, []);

  useEffect(() => {
    const listener = (event: Event) => {
      const customEvent = event as CustomEvent<{ chatEnabled?: boolean }>;
      if (typeof customEvent.detail?.chatEnabled !== "boolean") {
        return;
      }
      const nextEnabled = customEvent.detail.chatEnabled;
      setDockState((prev) => ({
        ...prev,
        enabled: nextEnabled,
        mode: nextEnabled ? prev.mode : "floating",
        open: nextEnabled ? prev.open : false,
      }));
      if (!nextEnabled) {
        try {
          window.localStorage.setItem(CHAT_DOCK_MODE_KEY, "floating");
          window.localStorage.setItem(CHAT_DOCK_OPEN_KEY, "false");
        } catch {}
      }
    };

    window.addEventListener("chat-config:changed", listener);
    return () => {
      window.removeEventListener("chat-config:changed", listener);
    };
  }, []);

  const setEnabled = useCallback((nextEnabled: boolean) => {
    setDockState((prev) => ({
      ...prev,
      enabled: nextEnabled,
      mode: nextEnabled ? prev.mode : "floating",
      open: nextEnabled ? prev.open : false,
    }));
    if (!nextEnabled) {
      try {
        window.localStorage.setItem(CHAT_DOCK_MODE_KEY, "floating");
        window.localStorage.setItem(CHAT_DOCK_OPEN_KEY, "false");
      } catch {}
    }
  }, []);

  const setMode = useCallback((nextMode: ChatDockMode) => {
    setDockState((prev) => {
      const resolvedMode = prev.enabled ? nextMode : "floating";
      try {
        window.localStorage.setItem(CHAT_DOCK_MODE_KEY, resolvedMode);
      } catch {}
      return { ...prev, mode: resolvedMode };
    });
  }, []);

  const setOpen = useCallback((nextOpen: boolean) => {
    setDockState((prev) => {
      const resolvedOpen = prev.enabled ? nextOpen : false;
      try {
        window.localStorage.setItem(CHAT_DOCK_OPEN_KEY, String(resolvedOpen));
      } catch {}
      return { ...prev, open: resolvedOpen };
    });
  }, []);

  const setSplitWidthPx = useCallback((nextWidth: number) => {
    const clamped = clampSplitWidth(nextWidth);
    setDockState((prev) => ({ ...prev, splitWidthPx: clamped }));
    try {
      window.localStorage.setItem(CHAT_DOCK_WIDTH_KEY, String(clamped));
    } catch {}
  }, []);

  const switchToFloating = useCallback(
    (nextOpen = true) => {
      setMode("floating");
      setOpen(enabled ? nextOpen : false);
    },
    [enabled, setMode, setOpen]
  );

  const switchToSplit = useCallback(() => {
    if (isMobile || !enabled) {
      setMode("floating");
      setOpen(enabled);
      return;
    }
    setMode("split");
    setOpen(true);
  }, [enabled, isMobile, setMode, setOpen]);

  const value = useMemo<ChatDockState>(
    () => ({
      enabled,
      mode,
      effectiveMode: isMobile || !enabled ? "floating" : mode,
      open: enabled ? open : false,
      splitWidthPx,
      isMobile,
      setEnabled,
      setMode,
      setOpen,
      setSplitWidthPx,
      switchToFloating,
      switchToSplit,
    }),
    [
      enabled,
      isMobile,
      mode,
      open,
      setEnabled,
      setMode,
      setOpen,
      setSplitWidthPx,
      splitWidthPx,
      switchToFloating,
      switchToSplit,
    ]
  );

  return <ChatDockContext.Provider value={value}>{children}</ChatDockContext.Provider>;
}

export function useChatDock() {
  const context = useContext(ChatDockContext);
  if (!context) {
    throw new Error("useChatDock must be used within ChatDockProvider.");
  }
  return context;
}
