"use client";

import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

export type ConversationProps = ComponentProps<"div">;

export function Conversation({ className, ...props }: ConversationProps) {
  return <div className={cn("relative flex-1 overflow-hidden", className)} role="log" {...props} />;
}

export type ConversationContentProps = ComponentProps<"div">;

export function ConversationContent({ className, ...props }: ConversationContentProps) {
  return <div className={cn("flex flex-col gap-3 p-4", className)} {...props} />;
}

export type ConversationEmptyStateProps = ComponentProps<"div"> & {
  title?: string;
  description?: string;
};

export function ConversationEmptyState({
  className,
  title = "暂无消息",
  description = "输入问题后即可开始对话",
  ...props
}: ConversationEmptyStateProps) {
  return (
    <div
      className={cn(
        "flex size-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-8 text-center",
        className
      )}
      {...props}
    >
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs text-muted-foreground">{description}</p>
    </div>
  );
}
