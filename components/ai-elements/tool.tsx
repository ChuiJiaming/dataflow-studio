"use client";

import type { HTMLAttributes, ReactNode } from "react";
import { IconAlertTriangle, IconCheck, IconLoader2 } from "@tabler/icons-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type ToolState = "loading" | "success" | "error";

export type ToolProps = HTMLAttributes<HTMLDivElement> & {
  state?: ToolState;
};

export function Tool({ className, state = "success", ...props }: ToolProps) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-border/70 bg-card",
        state === "error" ? "border-destructive/50" : undefined,
        className
      )}
      data-state={state}
      {...props}
    />
  );
}

export type ToolHeaderProps = HTMLAttributes<HTMLDivElement> & {
  title: string;
  description?: string;
  state?: ToolState;
  icon?: ReactNode;
  showStatus?: boolean;
};

function ToolStateBadge({ state }: { state: ToolState }) {
  if (state === "loading") {
    return (
      <Badge variant="outline" className="gap-1 text-[11px]">
        <IconLoader2 className="size-3 animate-spin" />
        处理中
      </Badge>
    );
  }

  if (state === "error") {
    return (
      <Badge variant="destructive" className="gap-1 text-[11px]">
        <IconAlertTriangle className="size-3" />
        失败
      </Badge>
    );
  }

  return (
    <Badge variant="outline" className="gap-1 text-[11px]">
      <IconCheck className="size-3 text-emerald-600" />
      完成
    </Badge>
  );
}

export function ToolHeader({
  title,
  description,
  state = "success",
  icon,
  showStatus = true,
  className,
  ...props
}: ToolHeaderProps) {
  return (
    <div
      className={cn("flex items-start justify-between gap-3 border-b bg-muted/20 px-3 py-2.5", className)}
      {...props}
    >
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-1.5">
          {icon ? <span className="text-muted-foreground">{icon}</span> : null}
          <div className="truncate text-sm font-medium">{title}</div>
        </div>
        {description ? <div className="line-clamp-2 text-xs text-muted-foreground">{description}</div> : null}
      </div>
      {showStatus ? <ToolStateBadge state={state} /> : null}
    </div>
  );
}

export type ToolContentProps = HTMLAttributes<HTMLDivElement>;

export function ToolContent({ className, ...props }: ToolContentProps) {
  return <div className={cn("space-y-3 px-3 py-3", className)} {...props} />;
}

export type ToolNoteProps = {
  children: ReactNode;
  tone?: "neutral" | "error";
};

export function ToolNote({ children, tone = "neutral" }: ToolNoteProps) {
  return (
    <div
      className={cn(
        "rounded-md border px-2.5 py-2 text-xs",
        tone === "error"
          ? "border-destructive/40 bg-destructive/10 text-destructive"
          : "border-border/60 bg-muted/20 text-muted-foreground"
      )}
    >
      {children}
    </div>
  );
}
