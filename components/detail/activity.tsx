"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { api, unwrap, type ApiSuccess } from "@/lib/api-client";
import { formatDateTime, relativeTime } from "@/lib/dates";
import { cn } from "@/lib/utils";

// The Activity panel of a detail page: who did what to this record and when, newest first,
// with the fields an edit changed (old → new). Prices are left out by the server without costing.view.

/** Record kinds the history endpoint knows (md_backend src/modules/audit/history.ts). */
export type HistoryKind =
  | "fabric"
  | "inward"
  | "cuttingBatch"
  | "stitchingIssue"
  | "stitchingReceipt"
  | "rework"
  | "wastageEntry"
  | "packingEntry"
  | "dispatch"
  | "import"
  | "article"
  | "ledgerEntry";

export interface HistoryEvent {
  id: string;
  at: string;
  type: string;
  label: string;
  severity: "info" | "notice" | "warning" | "critical";
  actor: { name: string; roleName: string | null } | null;
  reason: string | null;
  metadata: Record<string, unknown>;
}

export const historyKeys = {
  record: (kind: HistoryKind, id: string) => ["history", kind, id] as const,
};

export async function fetchHistory(kind: HistoryKind, id: string, signal?: AbortSignal): Promise<HistoryEvent[]> {
  return (await unwrap(api.get<ApiSuccess<{ events: HistoryEvent[] }>>(`/history/${kind}/${id}`, { signal }))).events;
}

/** "invoiceRef" → "Invoice ref". */
function fieldName(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();

  return words.charAt(0).toUpperCase() + words.slice(1);
}

function shown(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.map(shown).join(", ");
  if (typeof value === "object") return JSON.stringify(value);

  return String(value);
}

/** The fields whose value differs between two versions, in the order of `after`. */
export function describeChanges(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): { field: string; from: string; to: string }[] {
  const keys = [...new Set([...Object.keys(after), ...Object.keys(before)])];

  return keys
    .filter((key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null))
    .map((key) => ({
      field: fieldName(key),
      from: shown(before[key]),
      to: shown(after[key]),
    }));
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const DOT = {
  info: "bg-muted-foreground/60",
  notice: "bg-info",
  warning: "bg-destructive",
  critical: "bg-destructive",
} as const;

function Changes({ metadata }: { metadata: Record<string, unknown> }) {
  const { before, after } = metadata;

  if (!isRecord(before) || !isRecord(after)) return null;

  const changes = describeChanges(before, after);

  if (!changes.length) return null;

  return (
    <dl className="mt-2 grid gap-1 rounded-md bg-surface-subtle px-3 py-2 text-xs">
      {changes.map((change) => (
        <div key={change.field} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <dt className="min-w-24 text-muted-foreground">{change.field}</dt>
          <dd className="flex flex-wrap items-center gap-1.5 tabular-nums">
            <span className="text-muted-foreground line-through decoration-muted-foreground/50">{change.from}</span>
            <ArrowRight aria-label="changed to" className="size-3 text-muted-foreground" />
            <span className="font-medium">{change.to}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function ActivityTimeline({ kind, id }: { kind: HistoryKind; id: string }) {
  const query = useQuery({
    queryKey: historyKeys.record(kind, id),
    queryFn: ({ signal }) => fetchHistory(kind, id, signal),
  });

  if (query.isPending) {
    return (
      <div className="grid gap-3" aria-busy="true" aria-label="Loading activity">
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  if (query.isError) {
    return (
      <p className="text-xs text-muted-foreground">
        Couldn&apos;t load the activity.{" "}
        <button type="button" className="font-medium text-foreground underline" onClick={() => void query.refetch()}>
          Try again
        </button>
      </p>
    );
  }

  if (!query.data.length) return <p className="text-xs text-muted-foreground">No activity recorded yet.</p>;

  return (
    // A fixed height that scrolls: a long history never stretches the page. The left padding keeps the dots in view.
    <div className="-mr-2 max-h-[26rem] overflow-y-auto overscroll-contain pr-2 pl-1.5">
      <ol className="relative grid gap-4 border-l pl-4">
        {query.data.map((event) => (
          <li key={event.id} className="relative">
            <span
              aria-hidden
              className={cn(
                "absolute top-1.5 -left-[21px] size-2.5 rounded-full ring-2 ring-card",
                DOT[event.severity],
              )}
            />
            <p className="text-[13px] font-medium">{event.label}</p>
            <p className="text-xs text-muted-foreground">
              {event.actor ? `${event.actor.name}${event.actor.roleName ? ` · ${event.actor.roleName}` : ""} · ` : ""}
              <time dateTime={event.at} title={formatDateTime(event.at)}>
                {relativeTime(event.at)}
              </time>
            </p>
            <Changes metadata={event.metadata} />
            {event.reason ? <p className="mt-1 text-xs text-muted-foreground">Reason: {event.reason}</p> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
