"use client";

import { FileQuestion, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Page } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Metrics, Panel, type MetricItem } from "@/features/seasons/season-ui";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import { ActivityTimeline, type HistoryKind } from "./activity";

// One layout for every record's page: title with status, at most one primary action, key figures,
// the record's content on the left and its details + activity on the right (below on phones).

export function DetailPage({
  title,
  status,
  subtitle,
  back,
  actions,
  banner,
  metrics,
  aside,
  children,
}: {
  title: string;
  /** Status pills next to the subtitle (Posted, Bill pending, Edited, Deleted). */
  status?: ReactNode;
  subtitle?: ReactNode;
  back: { href: string; label: string };
  /** Primary button first, then Edit, then the ⋯ menu (ActionMenu). */
  actions?: ReactNode;
  /** A notice about the record as a whole (deleted, replaced by a newer version). */
  banner?: ReactNode;
  metrics?: (MetricItem | null | false)[];
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Page
      title={title}
      back={back}
      actions={actions}
      description={
        status || subtitle ? (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {status}
            {subtitle ? <span>{subtitle}</span> : null}
          </span>
        ) : undefined
      }
    >
      <div className="grid gap-5">
        {banner}
        {metrics ? <Metrics items={metrics} /> : null}
        <div className={cn("grid items-start gap-5", aside && "lg:grid-cols-[minmax(0,1fr)_20rem]")}>
          <div className="grid min-w-0 gap-5">{children}</div>
          {aside ? <aside className="grid min-w-0 gap-5">{aside}</aside> : null}
        </div>
      </div>
    </Page>
  );
}

const BANNER_TONES = {
  danger: "border-destructive/30 bg-destructive-soft text-destructive",
  neutral: "border-border bg-surface-subtle text-foreground",
  info: "border-info/30 bg-info-soft text-info",
} as const;

/** A full-width notice about the record: "Deleted on … by …", "Older version, see the current one". */
export function DetailBanner({
  tone = "neutral",
  icon: Icon,
  title,
  children,
  action,
}: {
  tone?: keyof typeof BANNER_TONES;
  icon?: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <div
      role="status"
      className={cn("flex flex-wrap items-start gap-3 rounded-lg border px-4 py-3", BANNER_TONES[tone])}
    >
      {Icon ? <Icon aria-hidden className="mt-0.5 size-4 shrink-0" /> : null}
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold">{title}</p>
        {children ? <div className="mt-0.5 text-xs text-foreground/80">{children}</div> : null}
      </div>
      {action ? (
        <Button variant="outline" size="sm" render={<Link href={action.href} />}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}

/** The right-hand Activity card. */
export function ActivityPanel({ kind, id }: { kind: HistoryKind; id: string }) {
  return (
    <Panel id="activity" title="Activity" description="Who did what, newest first.">
      <ActivityTimeline kind={kind} id={id} />
    </Panel>
  );
}

/** Loading, missing and failed states of a detail page; null once the record is there. */
export function DetailState({
  title,
  back,
  isPending,
  error,
  onRetry,
}: {
  title: string;
  back: { href: string; label: string };
  isPending: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  if (isPending) {
    return (
      <Page title={title} back={back}>
        <div className="grid gap-5" aria-busy="true" aria-label={`Loading ${title.toLowerCase()}`}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((tile) => (
              <Skeleton key={tile} className="h-20 rounded-lg" />
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <Skeleton className="h-72 rounded-xl" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
        </div>
      </Page>
    );
  }

  if (error instanceof ApiError && error.status === 404) {
    return (
      <Page title={title} back={back}>
        <EmptyState
          icon={FileQuestion}
          title="This record doesn't exist or was removed"
          description="It may have been deleted, or the link is wrong."
          action={
            <Button variant="outline" render={<Link href={back.href} />}>
              {back.label}
            </Button>
          }
        />
      </Page>
    );
  }

  if (error) {
    return (
      <Page title={title} back={back}>
        <ErrorState title={`Couldn't load this ${title.toLowerCase()}`} error={error} onRetry={onRetry} />
      </Page>
    );
  }

  return null;
}
