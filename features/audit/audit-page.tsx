"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownUp,
  Check,
  ChevronRight,
  Copy,
  Download,
  FileClock,
  Globe,
  Loader2,
  Monitor,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  UserRound,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { ListPagination } from "@/components/list-pagination";
import { Page } from "@/components/page-header";
import { SearchInput } from "@/components/search-input";
import { StatCard, StatCardSkeleton } from "@/components/stat-card";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusChip, type StatusTone } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { todayISO } from "@/features/fabric/lib/format";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { api, ApiError, unwrap, type ApiSuccess } from "@/lib/api-client";
import { downloadServerCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";

// Mirrors md_backend/src/modules/audit/audit.routes.ts.

type Severity = "info" | "notice" | "warning" | "critical";

interface AuditEvent {
  id: string;
  at: string;
  type: string;
  label: string;
  category: string;
  severity: Severity;
  outcome: "success" | "failure";
  actor: { id: string; name: string; roleKey: string | null; roleName: string | null } | null;
  target: { id: string; name: string | null; login: string | null } | null;
  record: { key: string; id: string } | null;
  reason: string | null;
  ip: string | null;
  userAgent: string | null;
  device: { browser: string; os: string; mobile: boolean } | null;
  sessionId: string | null;
  requestId: string | null;
  metadata: Record<string, unknown>;
}

interface AuditList {
  events: AuditEvent[];
  total: number;
  summary: { events: number; actors: number; failures: number; critical: number; ips: number };
}

interface Facets {
  types: { type: string; label: string; category: string; severity: Severity }[];
  categories: string[];
  severities: Severity[];
  actors: { id: string; name: string; role: string | null }[];
  roles: { key: string; name: string }[];
}

const SEVERITY: Record<Severity, { label: string; tone: StatusTone; dot: string }> = {
  info: { label: "Info", tone: "neutral", dot: "bg-muted-foreground/50" },
  notice: { label: "Notice", tone: "info", dot: "bg-info" },
  warning: { label: "Warning", tone: "warning", dot: "bg-warning" },
  critical: { label: "Critical", tone: "danger", dot: "bg-destructive" },
};

/** Where a record named in an event can be opened. */
const RECORD: Record<string, { label: string; href: (id: string) => string }> = {
  entryId: { label: "Packing entry", href: () => "/packing?tab=entries" },
  dispatchId: { label: "Dispatch", href: () => "/godown?tab=dispatches" },
  inwardId: { label: "Fabric purchase", href: () => "/fabric/purchases" },
  batchId: { label: "Cutting", href: (id) => `/cutting/${id}` },
  issueId: { label: "Stitching issue", href: () => "/stitching" },
  receiptId: { label: "Stitching receipt", href: () => "/stitching" },
  reworkId: { label: "Rework", href: () => "/rework" },
  teamId: { label: "Team", href: () => "/teams" },
  lotId: { label: "Lot", href: () => "/cutting" },
  articleId: { label: "Item", href: (id) => `/godown/${id}` },
  fabricId: { label: "Fabric", href: (id) => `/fabric/ledger?fabric=${id}` },
  karigarId: { label: "Person", href: (id) => `/karigar/payments?person=${id}` },
  invitationId: { label: "Invitation", href: () => "/karigar?tab=logins" },
};

const RANGES = [
  { value: "", label: "Last 7 days", days: 7 },
  { value: "1", label: "Last 24 hours", days: 1 },
  { value: "30", label: "Last 30 days", days: 30 },
  { value: "90", label: "Last 90 days", days: 90 },
  { value: "all", label: "All time", days: 0 },
  { value: "custom", label: "Custom range", days: 0 },
] as const;

const KEYS = [
  "q",
  "range",
  "from",
  "to",
  "category",
  "severity",
  "outcome",
  "actor",
  "role",
  "ip",
  "session",
  "record",
  "target",
  "person",
  "type",
  "sort",
  "event",
] as const;

type FilterKey = (typeof KEYS)[number];

/** The factory day `days - 1` days before today, so "last 1 day" is today. */
function daysAgo(days: number): string {
  const date = new Date(`${todayISO()}T00:00:00`);

  date.setDate(date.getDate() - days + 1);

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

const timeFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "medium" });

function relative(at: string): string {
  const seconds = Math.round((Date.now() - new Date(at).getTime()) / 1000);

  if (seconds < 45) return "just now";

  const minutes = Math.round(seconds / 60);

  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.round(minutes / 60);

  if (hours < 24) return `${hours} h ago`;

  const days = Math.round(hours / 24);

  return days < 7 ? `${days} d ago` : new Date(at).toLocaleDateString("en-IN", { dateStyle: "medium" });
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");

function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      className="inline-flex items-center gap-1.5 rounded px-1 font-mono text-xs break-all text-foreground hover:bg-muted"
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {value}
      {copied ? (
        <Check className="size-3 text-success" aria-hidden />
      ) : (
        <Copy className="size-3 opacity-50" aria-hidden />
      )}
    </button>
  );
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3 py-2 text-[13px]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function show(value: unknown): string {
  if (Array.isArray(value)) return value.length ? value.join(", ") : "—";

  if (value === null || value === undefined || value === "") return "—";

  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** "inwardId" → "Inward id" */
function keyLabel(key: string): string {
  const words = key.replace(/([A-Z])/g, " $1").toLowerCase();

  return words.charAt(0).toUpperCase() + words.slice(1);
}

function LinkButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant="outline" size="xs" onClick={onClick}>
      {children}
    </Button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      <dl className="divide-y rounded-lg border px-3">{children}</dl>
    </section>
  );
}

function EventSheet({
  id,
  onFilter,
  onOpenChange,
}: {
  id: string;
  onFilter: (patch: Partial<Record<FilterKey, string>>) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const query = useQuery({
    queryKey: ["audit", "event", id],
    queryFn: async ({ signal }) =>
      (await unwrap(api.get<ApiSuccess<{ event: AuditEvent }>>(`/audit-events/${id}`, { signal }))).event,
  });
  const event = query.data;
  const record = event?.record ? RECORD[event.record.key] : null;
  const details = Object.entries(event?.metadata ?? {}).filter(([key]) => key !== "reason");
  // Pivot: a fresh, all-time view narrowed to one person, address, session or record.
  const pivot = (patch: Partial<Record<FilterKey, string>>) =>
    onFilter({
      q: "",
      category: "",
      severity: "",
      outcome: "",
      actor: "",
      role: "",
      ip: "",
      session: "",
      record: "",
      target: "",
      person: "",
      type: "",
      ...patch,
      event: "",
      range: "all",
    });

  return (
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-xl">
        {query.isError ? (
          <ErrorState title="Could not load this event" error={query.error} onRetry={() => void query.refetch()} />
        ) : !event ? (
          <div className="grid gap-3 p-6" aria-busy>
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="mt-4 h-96" />
          </div>
        ) : (
          <>
            <SheetHeader>
              <div className="flex flex-wrap items-center gap-2">
                <StatusChip tone={SEVERITY[event.severity].tone}>{SEVERITY[event.severity].label}</StatusChip>
                {event.outcome === "failure" ? <StatusChip tone="danger">Failed</StatusChip> : null}
                <span className="text-xs text-muted-foreground">{event.category}</span>
              </div>
              <SheetTitle>{event.label}</SheetTitle>
              <SheetDescription>
                {timeFormat.format(new Date(event.at))} · {relative(event.at)}
              </SheetDescription>
            </SheetHeader>

            <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-6 pb-6">
              <Section title="Who">
                <DetailRow label="Done by">
                  {event.actor ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{event.actor.name}</span>
                      {event.actor.roleName ? <StatusChip>{event.actor.roleName}</StatusChip> : null}
                      <LinkButton onClick={() => pivot({ actor: event.actor!.id })}>All by them</LinkButton>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">No one signed in (a sign-in attempt or the system)</span>
                  )}
                </DetailRow>
                {event.actor ? (
                  <DetailRow label="Role then">
                    {event.actor.roleName ?? "—"}
                    <span className="text-xs text-muted-foreground"> · as it was when this happened</span>
                  </DetailRow>
                ) : null}
                {event.actor ? (
                  <DetailRow label="User id">
                    <CopyValue value={event.actor.id} label="user id" />
                  </DetailRow>
                ) : null}
                {event.target && event.target.id !== event.actor?.id ? (
                  <DetailRow label="Done to">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{event.target.name ?? "Unknown"}</span>
                      {event.target.login ? (
                        <span className="text-xs text-muted-foreground">{event.target.login}</span>
                      ) : null}
                      <LinkButton onClick={() => pivot({ person: event.target!.id })}>Their history</LinkButton>
                    </span>
                  </DetailRow>
                ) : null}
              </Section>

              <Section title="What and why">
                <DetailRow label="Event">
                  <span className="font-mono text-xs">{event.type}</span>
                </DetailRow>
                <DetailRow label="Reason">
                  {event.reason ? event.reason : <span className="text-muted-foreground">None given</span>}
                </DetailRow>
                {event.record ? (
                  <DetailRow label={record?.label ?? "Record"}>
                    <span className="flex flex-wrap items-center gap-3">
                      {record ? (
                        <Button
                          variant="outline"
                          size="xs"
                          render={<Link href={record.href(event.record.id)} />}
                          nativeButton={false}
                        >
                          Open
                        </Button>
                      ) : null}
                      <LinkButton onClick={() => pivot({ record: event.record!.id })}>All events for it</LinkButton>
                    </span>
                  </DetailRow>
                ) : null}
                {details.map(([key, value]) => (
                  <DetailRow key={key} label={keyLabel(key)}>
                    <span className="break-words">{show(value)}</span>
                  </DetailRow>
                ))}
              </Section>

              <Section title="Where from">
                <DetailRow label="IP address">
                  {event.ip ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <CopyValue value={event.ip} label="IP address" />
                      <LinkButton onClick={() => pivot({ ip: event.ip! })}>All from this address</LinkButton>
                    </span>
                  ) : (
                    "—"
                  )}
                </DetailRow>
                <DetailRow label="Device">
                  {event.device
                    ? `${event.device.browser} on ${event.device.os}${event.device.mobile ? " (mobile)" : ""}`
                    : "—"}
                </DetailRow>
                <DetailRow label="User agent">
                  <span className="text-xs break-all text-muted-foreground">{event.userAgent ?? "—"}</span>
                </DetailRow>
                <DetailRow label="Session">
                  {event.sessionId ? (
                    <span className="flex flex-wrap items-center gap-2">
                      <CopyValue value={event.sessionId} label="session id" />
                      <LinkButton onClick={() => pivot({ session: event.sessionId! })}>Whole session</LinkButton>
                    </span>
                  ) : (
                    "—"
                  )}
                </DetailRow>
                <DetailRow label="Request id">
                  {event.requestId ? <CopyValue value={event.requestId} label="request id" /> : "—"}
                </DetailRow>
                <DetailRow label="Event id">
                  <CopyValue value={event.id} label="event id" />
                </DetailRow>
              </Section>

              <details className="rounded-lg border px-3 py-2 text-[13px]">
                <summary className="cursor-pointer text-muted-foreground">Raw event (JSON)</summary>
                <pre className="mt-2 max-h-72 overflow-auto rounded bg-muted p-3 text-xs">
                  {JSON.stringify(event, null, 2)}
                </pre>
              </details>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function FilterSelect({
  label,
  value,
  items,
  onChange,
  className,
}: {
  label: string;
  value: string;
  items: { value: string; label: string; description?: string }[];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <Select items={items} value={value} onValueChange={(next) => onChange(String(next ?? ""))}>
      <SelectTrigger aria-label={label} className={cn("w-full bg-card sm:w-auto sm:min-w-36", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value || "any"} value={item.value} description={item.description}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const short = (id: string) => `${id.slice(0, 8)}…`;

export function AuditPage() {
  const url = useUrlFilters(KEYS);
  const { filters, setFilters, page, pageSize } = url;
  const [exporting, setExporting] = useState(false);
  const range = RANGES.find((item) => item.value === filters.range) ?? RANGES[0];
  const dates =
    range.value === "custom"
      ? { from: filters.from || undefined, to: filters.to || undefined }
      : range.days > 0
        ? { from: daysAgo(range.days), to: undefined }
        : { from: undefined, to: undefined };

  const params: Record<string, string | undefined> = {
    q: filters.q || undefined,
    ...dates,
    category: filters.category || undefined,
    severity: filters.severity || undefined,
    outcome: filters.outcome || undefined,
    actorId: filters.actor || undefined,
    role: filters.role || undefined,
    ip: filters.ip || undefined,
    sessionId: filters.session || undefined,
    recordId: filters.record || undefined,
    targetId: filters.target || undefined,
    personId: filters.person || undefined,
    type: filters.type || undefined,
    sort: filters.sort === "asc" ? "asc" : undefined,
  };
  const sent = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined));

  const list = useQuery({
    queryKey: ["audit", "list", sent, page, pageSize],
    queryFn: async ({ signal }) =>
      unwrap(api.get<ApiSuccess<AuditList>>("/audit-events", { params: { ...sent, page, pageSize }, signal })),
    placeholderData: keepPreviousData,
  });
  const facets = useQuery({
    queryKey: ["audit", "facets"],
    queryFn: async ({ signal }) => unwrap(api.get<ApiSuccess<Facets>>("/audit-events/facets", { signal })),
    staleTime: 60_000,
  });
  const data = list.data;
  const actorName = (id: string) => facets.data?.actors.find((actor) => actor.id === id)?.name ?? short(id);

  // Active filters as removable chips (time and search have their own controls).
  const chips = [
    filters.category && { key: "category", label: `Area: ${filters.category}` },
    filters.severity && {
      key: "severity",
      label: `Severity: ${SEVERITY[filters.severity as Severity]?.label ?? filters.severity}`,
    },
    filters.outcome && { key: "outcome", label: filters.outcome === "failure" ? "Failed only" : "Succeeded only" },
    filters.actor && { key: "actor", label: `By ${actorName(filters.actor)}` },
    filters.role && {
      key: "role",
      label: `Role: ${facets.data?.roles.find((role) => role.key === filters.role)?.name ?? filters.role}`,
    },
    filters.type && {
      key: "type",
      label: `Action: ${facets.data?.types.find((type) => type.type === filters.type)?.label ?? filters.type}`,
    },
    filters.ip && { key: "ip", label: `IP ${filters.ip}` },
    filters.session && { key: "session", label: `Session ${short(filters.session)}` },
    filters.record && { key: "record", label: `Record ${short(filters.record)}` },
    filters.target && { key: "target", label: `Done to ${actorName(filters.target)}` },
    filters.person && { key: "person", label: `By or to ${actorName(filters.person)}` },
  ].filter(Boolean) as { key: FilterKey; label: string }[];
  const filtered = chips.length > 0 || Boolean(filters.q);

  const exportCsv = async () => {
    setExporting(true);

    try {
      await downloadServerCsv("/audit-events/export", params);
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Could not export.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <RequirePermission permission="audit.view" title="Audit Log">
      <Page
        title="Audit Log"
        description="Every change and sign-in: who did it, in which role, when, why, and from which address and device. Entries can never be edited or deleted."
        actions={
          <>
            <Button variant="outline" onClick={() => void list.refetch()} disabled={list.isFetching}>
              <RefreshCw className={cn(list.isFetching && "animate-spin")} aria-hidden />
              Refresh
            </Button>
            <Button variant="outline" onClick={() => void exportCsv()} disabled={exporting || !data?.total}>
              {exporting ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
              Export CSV
            </Button>
          </>
        }
      >
        <div className="grid gap-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {data ? (
              <>
                <StatCard
                  label="Events"
                  icon={FileClock}
                  value={data.summary.events.toLocaleString("en-IN")}
                  context={range.label}
                />
                <StatCard label="People" icon={Users} value={String(data.summary.actors)} context="Who did something" />
                <StatCard
                  label="Failed sign-ins"
                  icon={AlertTriangle}
                  value={String(data.summary.failures)}
                  context="Wrong password or blocked"
                  tone={data.summary.failures ? "warning" : "default"}
                  onClick={() => setFilters({ outcome: "failure" })}
                />
                <StatCard
                  label="Critical changes"
                  icon={ShieldAlert}
                  value={String(data.summary.critical)}
                  context="Access, roles and logins"
                  tone={data.summary.critical ? "danger" : "default"}
                  onClick={() => setFilters({ severity: "critical" })}
                />
                <StatCard
                  label="IP addresses"
                  icon={Globe}
                  value={String(data.summary.ips)}
                  context="Different addresses"
                />
              </>
            ) : (
              Array.from({ length: 5 }, (_, index) => <StatCardSkeleton key={index} />)
            )}
          </div>

          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput
                label="Search the audit log"
                placeholder="Search person, action, IP, record, details…"
                value={filters.q}
                onChange={(q) => setFilters({ q })}
                className="w-full bg-card lg:w-80"
              />
              <FilterSelect
                label="Time"
                value={range.value}
                items={RANGES.map((item) => ({ value: item.value, label: item.label }))}
                onChange={(value) =>
                  setFilters(
                    value === "custom"
                      ? { range: value, from: daysAgo(7), to: todayISO() }
                      : { range: value, from: "", to: "" },
                  )
                }
              />
              {range.value === "custom" ? (
                <>
                  <Input
                    type="date"
                    aria-label="From"
                    className="w-38 bg-card"
                    value={filters.from}
                    max={filters.to || todayISO()}
                    onChange={(event) => setFilters({ from: event.target.value })}
                  />
                  <Input
                    type="date"
                    aria-label="To"
                    className="w-38 bg-card"
                    value={filters.to}
                    min={filters.from}
                    max={todayISO()}
                    onChange={(event) => setFilters({ to: event.target.value })}
                  />
                </>
              ) : null}
              <FilterSelect
                label="Area"
                value={filters.category}
                items={[
                  { value: "", label: "All areas" },
                  ...(facets.data?.categories ?? []).map((category) => ({ value: category, label: category })),
                ]}
                onChange={(category) => setFilters({ category, type: "" })}
              />
              <FilterSelect
                label="Action"
                value={filters.type}
                className="sm:max-w-60"
                items={[
                  { value: "", label: "All actions" },
                  ...(facets.data?.types ?? [])
                    .filter((type) => !filters.category || type.category === filters.category)
                    .map((type) => ({ value: type.type, label: type.label, description: type.category })),
                ]}
                onChange={(type) => setFilters({ type })}
              />
              <FilterSelect
                label="Person"
                value={filters.actor}
                items={[
                  { value: "", label: "Anyone" },
                  ...(facets.data?.actors ?? []).map((actor) => ({
                    value: actor.id,
                    label: actor.name,
                    description: actor.role ?? undefined,
                  })),
                ]}
                onChange={(actor) => setFilters({ actor })}
              />
              <FilterSelect
                label="Role"
                value={filters.role}
                items={[
                  { value: "", label: "Any role" },
                  ...(facets.data?.roles ?? []).map((role) => ({ value: role.key, label: role.name })),
                ]}
                onChange={(role) => setFilters({ role })}
              />
              <FilterSelect
                label="Severity"
                value={filters.severity}
                items={[
                  { value: "", label: "Any severity" },
                  ...(Object.keys(SEVERITY) as Severity[]).map((severity) => ({
                    value: severity,
                    label: SEVERITY[severity].label,
                  })),
                ]}
                onChange={(severity) => setFilters({ severity })}
              />
              <FilterSelect
                label="Outcome"
                value={filters.outcome}
                items={[
                  { value: "", label: "Any outcome" },
                  { value: "success", label: "Succeeded" },
                  { value: "failure", label: "Failed" },
                ]}
                onChange={(outcome) => setFilters({ outcome })}
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setFilters({ sort: filters.sort === "asc" ? "" : "asc" })}
                aria-label={filters.sort === "asc" ? "Showing oldest first" : "Showing newest first"}
              >
                <ArrowDownUp aria-hidden />
                {filters.sort === "asc" ? "Oldest first" : "Newest first"}
              </Button>
            </div>
            {filtered ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {chips.map((chip) => (
                  <span
                    key={chip.key}
                    className="inline-flex items-center gap-1 rounded-full border bg-card py-0.5 pr-1 pl-2.5 text-xs"
                  >
                    {chip.label}
                    <button
                      type="button"
                      aria-label={`Remove filter ${chip.label}`}
                      className="rounded-full p-0.5 hover:bg-muted"
                      onClick={() => setFilters({ [chip.key]: "" })}
                    >
                      <X className="size-3" aria-hidden />
                    </button>
                  </span>
                ))}
                <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={url.clearFilters}>
                  Clear all
                </Button>
              </div>
            ) : null}
          </div>

          {list.isError ? (
            <ErrorState title="Could not load the audit log" error={list.error} onRetry={() => void list.refetch()} />
          ) : (
            <div className="overflow-hidden rounded-lg border bg-card">
              <div className="relative overflow-x-auto">
                <table className={cn("w-full text-[13px]", list.isPlaceholderData && "opacity-60")}>
                  <thead className="border-b bg-surface-subtle text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium whitespace-nowrap">Time</th>
                      <th className="px-4 py-2.5 text-left font-medium">Who</th>
                      <th className="px-4 py-2.5 text-left font-medium">Action</th>
                      <th className="hidden px-4 py-2.5 text-left font-medium lg:table-cell">Reason / details</th>
                      <th className="hidden px-4 py-2.5 text-left font-medium md:table-cell">Where from</th>
                      <th className="w-8 px-2 py-2.5">
                        <span className="sr-only">Open</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {!data
                      ? Array.from({ length: 8 }, (_, index) => (
                          <tr key={index}>
                            <td colSpan={6} className="px-4 py-3">
                              <Skeleton className="h-8" />
                            </td>
                          </tr>
                        ))
                      : data.events.map((event) => (
                          <tr
                            key={event.id}
                            tabIndex={0}
                            aria-label={`${event.label}, ${relative(event.at)}`}
                            className={cn(
                              "cursor-pointer align-top transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted/60",
                              event.outcome === "failure" && "bg-destructive-soft/30",
                            )}
                            onClick={() => setFilters({ event: event.id })}
                            onKeyDown={(key) => (key.key === "Enter" ? setFilters({ event: event.id }) : undefined)}
                          >
                            <td className="px-4 py-2.5 whitespace-nowrap" title={timeFormat.format(new Date(event.at))}>
                              <p className="font-medium">{relative(event.at)}</p>
                              <p className="text-xs text-muted-foreground tabular-nums">
                                {new Date(event.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                              </p>
                            </td>
                            <td className="px-4 py-2.5">
                              {event.actor ? (
                                <div className="flex items-center gap-2.5">
                                  <span
                                    aria-hidden
                                    className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border bg-muted text-[11px] font-semibold text-muted-foreground"
                                  >
                                    {initials(event.actor.name) || <UserRound className="size-3.5" />}
                                  </span>
                                  <div className="min-w-0">
                                    <p className="truncate font-medium">{event.actor.name}</p>
                                    <p className="truncate text-xs text-muted-foreground">
                                      {event.actor.roleName ?? "—"}
                                    </p>
                                  </div>
                                </div>
                              ) : (
                                <span className="text-muted-foreground">{event.target?.login ?? "Not signed in"}</span>
                              )}
                            </td>
                            <td className="px-4 py-2.5">
                              <p className="flex items-center gap-2 font-medium">
                                <span
                                  aria-hidden
                                  className={cn("size-2 shrink-0 rounded-full", SEVERITY[event.severity].dot)}
                                />
                                {event.label}
                                {event.outcome === "failure" ? <StatusChip tone="danger">Failed</StatusChip> : null}
                              </p>
                              <p className="pl-4 text-xs text-muted-foreground">
                                {event.category}
                                {event.target?.name && event.actor && event.target.id !== event.actor.id
                                  ? ` · to ${event.target.name}`
                                  : ""}
                              </p>
                            </td>
                            <td className="hidden max-w-80 px-4 py-2.5 lg:table-cell">
                              <p className="line-clamp-2 text-muted-foreground">
                                {event.reason ??
                                  Object.entries(event.metadata)
                                    .filter(([key, value]) => !key.endsWith("Id") && value !== null && value !== "")
                                    .slice(0, 3)
                                    .map(([key, value]) => `${keyLabel(key)}: ${show(value)}`)
                                    .join(" · ")}
                              </p>
                            </td>
                            <td className="hidden px-4 py-2.5 md:table-cell">
                              <p className="font-mono text-xs">{event.ip ?? "—"}</p>
                              {event.device ? (
                                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                                  {event.device.mobile ? (
                                    <Smartphone className="size-3" aria-hidden />
                                  ) : (
                                    <Monitor className="size-3" aria-hidden />
                                  )}
                                  {event.device.browser} · {event.device.os}
                                </p>
                              ) : null}
                            </td>
                            <td className="px-2 py-2.5 text-muted-foreground">
                              <ChevronRight className="size-4" aria-hidden />
                            </td>
                          </tr>
                        ))}
                  </tbody>
                </table>
              </div>
              {data && data.total === 0 ? (
                <EmptyState
                  icon={FileClock}
                  title={filtered || range.days ? "Nothing matches" : "No events yet"}
                  description={
                    filtered || range.days
                      ? "Widen the time range or clear a filter."
                      : "Sign-ins and changes appear here as they happen."
                  }
                  action={
                    <Button variant="outline" size="sm" onClick={() => url.resetTo({ range: "all" })}>
                      Show everything
                    </Button>
                  }
                />
              ) : null}
              {data && data.total > 0 ? (
                <div className="border-t px-4 py-2">
                  <ListPagination
                    page={page}
                    pageSize={pageSize}
                    total={data.total}
                    onPageChange={url.setPage}
                    onPageSizeChange={url.setPageSize}
                  />
                </div>
              ) : null}
            </div>
          )}
        </div>

        {filters.event ? (
          <EventSheet
            key={filters.event}
            id={filters.event}
            onFilter={setFilters}
            onOpenChange={(open) => (open ? undefined : setFilters({ event: "" }))}
          />
        ) : null}
      </Page>
    </RequirePermission>
  );
}
