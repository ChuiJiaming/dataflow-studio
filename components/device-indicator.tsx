"use client";

import {
  IconBrandAndroid,
  IconBrandApple,
  IconBrandChrome,
  IconBrandEdge,
  IconBrandFirefox,
  IconBrandOpera,
  IconBrandSafari,
  IconBrandUbuntu,
  IconBrandWindows,
  IconBrowser,
  IconDeviceDesktop,
  IconDeviceMobile,
} from "@tabler/icons-react";
import type { ComponentType } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type DeviceIndicatorProps = {
  userAgent?: string | null;
  ip?: string | null;
  className?: string;
};

type DeviceMeta = {
  osLabel: string;
  browserLabel: string;
  osIcon: ComponentType<{ className?: string }>;
  browserIcon: ComponentType<{ className?: string }>;
};

function parseDeviceMeta(userAgent?: string | null): DeviceMeta {
  const ua = (userAgent || "").trim();
  const normalized = ua.toLowerCase();

  let osLabel = "未知系统";
  let osIcon: DeviceMeta["osIcon"] = IconDeviceDesktop;

  if (normalized.includes("windows")) {
    osLabel = "Windows";
    osIcon = IconBrandWindows;
  } else if (
    (normalized.includes("macintosh") || normalized.includes("mac os x")) &&
    !normalized.includes("iphone") &&
    !normalized.includes("ipad")
  ) {
    osLabel = "macOS";
    osIcon = IconBrandApple;
  } else if (
    normalized.includes("iphone") ||
    normalized.includes("ipad") ||
    normalized.includes("ipod")
  ) {
    osLabel = "iOS";
    osIcon = IconDeviceMobile;
  } else if (normalized.includes("android")) {
    osLabel = "Android";
    osIcon = IconBrandAndroid;
  } else if (normalized.includes("linux")) {
    osLabel = "Linux";
    osIcon = IconBrandUbuntu;
  }

  let browserLabel = "未知浏览器";
  let browserIcon: DeviceMeta["browserIcon"] = IconBrowser;

  if (
    normalized.includes("edg/") ||
    normalized.includes("edga/") ||
    normalized.includes("edgios/")
  ) {
    browserLabel = "Edge";
    browserIcon = IconBrandEdge;
  } else if (
    normalized.includes("opr/") ||
    normalized.includes("opera") ||
    normalized.includes("opios")
  ) {
    browserLabel = "Opera";
    browserIcon = IconBrandOpera;
  } else if (normalized.includes("firefox/") || normalized.includes("fxios")) {
    browserLabel = "Firefox";
    browserIcon = IconBrandFirefox;
  } else if (
    (normalized.includes("chrome/") || normalized.includes("crios")) &&
    !normalized.includes("edg/") &&
    !normalized.includes("opr/")
  ) {
    browserLabel = "Chrome";
    browserIcon = IconBrandChrome;
  } else if (
    normalized.includes("safari/") &&
    !normalized.includes("chrome/") &&
    !normalized.includes("crios")
  ) {
    browserLabel = "Safari";
    browserIcon = IconBrandSafari;
  }

  return { osLabel, browserLabel, osIcon, browserIcon };
}

export function DeviceIndicator({ userAgent, ip, className }: DeviceIndicatorProps) {
  const ua = userAgent?.trim();
  if (!ua) {
    return <span className="text-xs text-muted-foreground">-</span>;
  }

  const { osLabel, browserLabel, osIcon: OsIcon, browserIcon: BrowserIcon } =
    parseDeviceMeta(ua);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/30 px-1.5 py-1 text-muted-foreground",
              className
            )}
          >
            <OsIcon className="size-3.5" />
            <BrowserIcon className="size-3.5" />
          </span>
        }
      />
      <TooltipContent align="start" side="top" className="max-w-[360px]">
        <div className="flex flex-col gap-1">
          <span>
            {osLabel} / {browserLabel}
          </span>
          {ip ? <span>IP: {ip}</span> : null}
          <span className="text-[11px] break-all text-background/90">{ua}</span>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
