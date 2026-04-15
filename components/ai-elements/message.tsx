"use client";

import type { HTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/utils";

type MessageFrom = "user" | "assistant";

export type MessageProps = HTMLAttributes<HTMLDivElement> & {
  from: MessageFrom;
};

export function Message({ className, from, ...props }: MessageProps) {
  return (
    <div
      className={cn("flex w-full flex-col gap-2", from === "user" ? "items-end" : "items-start", className)}
      {...props}
    />
  );
}

export type MessageContentProps = HTMLAttributes<HTMLDivElement>;

export function MessageContent({ className, ...props }: MessageContentProps) {
  return (
    <div
      className={cn(
        "w-fit min-w-0 max-w-[88%] rounded-xl border px-3 py-2 text-sm leading-relaxed",
        "data-[from=user]:border-primary/20 data-[from=user]:bg-primary/10 data-[from=user]:text-primary",
        "data-[from=assistant]:border-border data-[from=assistant]:bg-background data-[from=assistant]:text-foreground",
        className
      )}
      {...props}
    />
  );
}

export type MessageResponseProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
};

export function MessageResponse({ className, children, ...props }: MessageResponseProps) {
  return (
    <div className={cn("prose prose-sm dark:prose-invert max-w-none [&_p]:my-1 [&_ul]:my-1 [&_ol]:my-1", className)} {...props}>
      {children}
    </div>
  );
}
