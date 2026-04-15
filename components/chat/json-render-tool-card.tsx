"use client";

import { Component, type ReactNode } from "react";
import Link from "next/link";
import { defineCatalog } from "@json-render/core";
import { JSONUIProvider, defineRegistry, Renderer } from "@json-render/react";
import { schema as jsonRenderSchema } from "@json-render/react/schema";
import { z } from "zod";

import { Badge } from "@/components/ui/badge";
import type { JsonRenderSpec } from "@/lib/chat-tools";

const toolCardCatalog = defineCatalog(jsonRenderSchema, {
  components: {
    ToolCard: {
      props: z.object({
        title: z.string(),
        description: z.string().nullable().optional(),
        status: z.string().nullable().optional(),
        metrics: z
          .array(
            z.object({
              label: z.string(),
              value: z.string(),
            })
          )
          .optional(),
        actions: z
          .array(
            z.object({
              label: z.string(),
              href: z.string(),
              disabled: z.boolean().optional(),
            })
          )
          .optional(),
      }),
      description: "Tool result card",
    },
  },
  actions: {},
});

const { registry } = defineRegistry(toolCardCatalog, {
  components: {
    ToolCard: ({ props }) => (
      <div className="space-y-3">
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-3">
            <h4 className="text-sm font-medium">{props.title}</h4>
            {props.status ? (
              <Badge variant="outline" className="shrink-0 text-[11px]">
                {props.status}
              </Badge>
            ) : null}
          </div>
          {props.description ? (
            <p className="text-xs text-muted-foreground">{props.description}</p>
          ) : null}
        </div>
        {Array.isArray(props.metrics) && props.metrics.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {props.metrics.map((metric) => (
              <div key={`${metric.label}-${metric.value}`} className="rounded-md border bg-background px-2 py-1.5">
                <div className="text-[11px] text-muted-foreground">{metric.label}</div>
                <div className="font-mono text-xs text-foreground">{metric.value}</div>
              </div>
            ))}
          </div>
        ) : null}
        {Array.isArray(props.actions) && props.actions.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {props.actions.map((action) =>
              action.disabled ? (
                <span
                  key={`${action.label}-${action.href}`}
                  className="inline-flex h-7 items-center rounded-md border px-2.5 text-xs text-muted-foreground"
                >
                  {action.label}
                </span>
              ) : (
                <Link
                  key={`${action.label}-${action.href}`}
                  href={action.href}
                  target={action.href.startsWith("http") ? "_blank" : undefined}
                  className="inline-flex h-7 items-center rounded-md border px-2.5 text-xs transition-colors hover:bg-accent"
                >
                  {action.label}
                </Link>
              )
            )}
          </div>
        ) : null}
      </div>
    ),
  },
});

function isJsonRenderSpec(input: unknown): input is JsonRenderSpec {
  if (typeof input !== "object" || !input) {
    return false;
  }

  const value = input as { root?: unknown; elements?: unknown };
  return typeof value.root === "string" && typeof value.elements === "object" && value.elements !== null;
}

export function JsonRenderToolCard({
  spec,
  fallback = null,
}: {
  spec: unknown;
  fallback?: ReactNode;
}) {
  if (!isJsonRenderSpec(spec)) {
    return fallback;
  }

  return (
    <JsonRenderErrorBoundary fallback={fallback}>
      <JSONUIProvider registry={registry}>
        <Renderer spec={spec} registry={registry} />
      </JSONUIProvider>
    </JsonRenderErrorBoundary>
  );
}

class JsonRenderErrorBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode; fallback: ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
    };
  }

  static getDerivedStateFromError() {
    return {
      hasError: true,
    };
  }

  componentDidCatch() {}

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}
