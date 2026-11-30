"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Boxes,
  ChevronRight,
  ClipboardList,
  Printer,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { SearchInput } from "@/components/search-input";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { FlowChart, Kpi } from "@/features/dashboard/components/dashboard-overview";
import type { Dashboard, Flow, Ranked } from "@/features/dashboard/dashboard.api";
import { todayISO } from "@/features/fabric/lib/format";
import { useSeason } from "@/features/seasons/season-context";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

import { groupReports, reportCategoryHref } from "../lib/report-categories";
import { rangeForPeriod, REPORT_PERIODS, shortReportDate, type ReportPeriod } from "../lib/report-period";

import type { ReportData, ReportMeta } from "../reports.types";

interface ReportOverview {
  range: Dashboard["range"];
  flow: (NonNullable<Dashboard["flow"]> & { visible: Flow[] }) | null;
  pipeline:
    | {
        toIssue: number | null;
        withTeams: number | null;
        inRework: number | null;
        toPack: number | null;
        inGodown: number | null;
      }
    | null;
  rejects: { rejected: number; sentToRework: number } | null;
  teams: { jogadi: Ranked[] | null; packing: Ranked[] | null } | null;
  fabric: {
    lowStock: { id: string; name: string; unit: string; balance: number; threshold: number }[];
    purchases: number;
    purchasedAmount: string | null;
  } | null;
}

function OverviewSkeleton() {
  return (
    <div className="grid gap-4" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-36" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-96 lg:col-span-2" />
        <Skeleton className="h-96" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}

function PipelineCard({ data }: { data: NonNullable<ReportOverview["pipeline"]> }) {
  const stages = [
    { label: "Cut, waiting to issue", value: data.toIssue, href: "/stitching" },
    { label: "With Jogadi teams", value: data.withTeams, href: "/stitching" },
    { label: "In rework", value: data.inRework, href: "/rework" },
    { label: "Good, waiting to pack", value: data.toPack, href: "/packing" },
    { label: "In the godown", value: data.inGodown, href: "/godown" },
  ].filter((stage): stage is typeof stage & { value: number } => stage.value !== null);
  const max = Math.max(1, ...stages.map((stage) => stage.value));

  if (stages.length === 0) return null;

  return (
    <section className="grid content-start gap-4 rounded-xl border bg-card p-4 shadow-xs sm:p-5" aria-labelledby="pipeline-title">
      <div>
        <h2 id="pipeline-title" className="text-base font-semibold">Where pieces are now</h2>
        <p className="mt-1 text-[13px] text-muted-foreground">Current queue across active lots</p>
      </div>
      <ul className="grid gap-3">
        {stages.map((stage) => (
          <li key={stage.label}>
            <Link href={stage.href} className="group grid gap-1.5 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/40">
              <span className="flex items-center justify-between gap-3 text-[13px]">
                <span className="font-medium group-hover:underline">{stage.label}</span>
                <span className="font-semibold tabular-nums">{stage.value.toLocaleString("en-IN")} pcs</span>
              </span>
              <span className="h-2 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full" style={{ width: `${(stage.value / max) * 100}%`, background: "var(--viz-seq)" }} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">These are current balances, independent of the activity period above.</p>
    </section>
  );
}

function OutputList({
  rows,
  title,
  description,
  href,
  actionLabel = "Full report",
}: {
  rows: Ranked[];
  title: string;
  description: string;
  href: string;
  actionLabel?: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.pieces));
  const headingId = `overview-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  return (
    <section className="grid content-start gap-4 rounded-xl border bg-card p-4 shadow-xs sm:p-5" aria-labelledby={headingId}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id={headingId} className="text-base font-semibold">{title}</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">{description}</p>
        </div>
        <Link href={href} className="shrink-0 text-[13px] font-medium text-link underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2">
          {actionLabel}
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-muted-foreground">No output in this period.</p>
      ) : (
        <ol className="grid gap-3">
          {rows.map((row, index) => (
            <li key={row.id} className="grid gap-1.5">
              <div className="flex items-center justify-between gap-3 text-[13px]">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="grid size-6 shrink-0 place-items-center rounded-md bg-muted text-[11px] font-semibold text-muted-foreground">{index + 1}</span>
                  <span className="truncate font-medium">{row.name}</span>
                </span>
                <span className="shrink-0 tabular-nums">{row.pieces.toLocaleString("en-IN")} pcs</span>
              </div>
              <span className="ml-8 h-1.5 overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-viz-seq" style={{ width: `${(row.pieces / max) * 100}%` }} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function LotProgressChart({ rows }: { rows: ReportData["rows"] }) {
  const chartRows = rows.slice(0, 6).map((row) => ({
    lot: String(row.lot ?? "—"),
    cut: Number(row.cut ?? 0),
    good: Number(row.good ?? 0),
    packed: Number(row.packed ?? 0),
  }));

  if (chartRows.length === 0) return <p className="py-10 text-center text-[13px] text-muted-foreground">No lots to compare.</p>;

  return (
    <div className="h-72 min-w-0" role="img" aria-label="Cut, good, and packed quantities for the six most recent lots">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartRows} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
          <XAxis dataKey="lot" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
          <YAxis tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} allowDecimals={false} width={44} />
          <Tooltip cursor={{ fill: "var(--muted)" }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="cut" name="Cut" fill="var(--viz-1)" radius={[3, 3, 0, 0]} />
          <Bar dataKey="good" name="Good" fill="var(--viz-2)" radius={[3, 3, 0, 0]} />
          <Bar dataKey="packed" name="Packed" fill="var(--viz-3)" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ReportsOverview({ reports }: { reports: ReportMeta[] }) {
  const { filters, setFilters } = useUrlFilters(["report", "period", "from", "to"]);
  const season = useSeason();
  const fallback: ReportPeriod = season?.archive ? "season" : "30";
  const preset = (REPORT_PERIODS.some((item) => item.value === filters.period) ? filters.period : fallback) as ReportPeriod;
  const range = rangeForPeriod(preset, filters.from, filters.to, season?.range ?? null);
  const seasonId = (preset === "season" || season?.archive) ? season?.season?.id : undefined;
  const groupList = useMemo(() => groupReports(reports), [reports]);
  const [find, setFind] = useState("");
  const shownGroups = useMemo(() => groupReports(reports, find), [reports, find]);
  const overview = useQuery({
    queryKey: ["reports", "overview", range, seasonId],
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<ReportOverview>>("/reports/overview", {
      params: { ...range, ...(seasonId ? { seasonId } : {}) },
      signal,
    })),
    placeholderData: keepPreviousData,
  });
  const canSeeLots = reports.some((report) => report.key === "lot-production");
  const lotProduction = useQuery({
    queryKey: ["reports", "lot-production", "overview-preview"],
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<ReportData>>("/reports/lot-production", { signal })),
    enabled: canSeeLots,
    staleTime: 30_000,
  });
  const data = overview.data;
  const flowData = data?.flow;
  const visibleFlows = flowData?.visible ?? [];
  const canSeeQueues = Boolean(data?.pipeline && (data.pipeline.toIssue !== null || data.pipeline.withTeams !== null || data.pipeline.toPack !== null || data.pipeline.inGodown !== null));
  const lowStock = data?.fabric?.lowStock ?? [];
  const categoryHref = (slug: string) => reportCategoryHref(slug, {
    period: preset,
    from: preset === "custom" ? range.from : "",
    to: preset === "custom" ? range.to : "",
  });
  const reportHref = (key: string) => {
    const report = reports.find((item) => item.key === key);
    const category = report ? groupList.find((item) => item.name === report.group) : undefined;

    return category ? categoryHref(category.slug) : "/reports";
  };

  const setPeriod = (value: ReportPeriod) => {
    if (value === "custom") {
      setFilters({ period: value, from: range.from, to: range.to });
      return;
    }
    setFilters({ period: value === fallback ? "" : value, from: "", to: "" });
  };

  return (
    <div className="grid min-w-0 gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">Reports overview</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Live production, stock, quality, and workforce data from your posted records.</p>
        </div>
        <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
          <Printer aria-hidden />
          Print overview
        </Button>
      </header>

      <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border bg-card p-3 print:hidden">
        <SegmentedControl
          aria-label="Overview period"
          value={preset}
          onValueChange={(value) => setPeriod(value as ReportPeriod)}
          options={REPORT_PERIODS.filter((item) => item.value !== "season" || season?.range)}
        />
        {preset === "custom" ? (
          <span className="flex items-center gap-1.5">
            <Input type="date" aria-label="From" className="h-9 w-36 bg-card" value={range.from} max={range.to} onChange={(event) => event.target.value && setFilters({ from: event.target.value })} />
            <span className="text-muted-foreground">to</span>
            <Input type="date" aria-label="To" className="h-9 w-36 bg-card" value={range.to} min={range.from} max={todayISO()} onChange={(event) => event.target.value && setFilters({ to: event.target.value })} />
          </span>
        ) : null}
        <p className="ml-auto flex items-center gap-2 text-xs text-muted-foreground tabular-nums" aria-live="polite">
          {overview.isFetching ? <RefreshCw className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {shortReportDate(range.from)} – {shortReportDate(range.to)}
          {data ? ` · compared with the ${data.range.days} days before` : ""}
        </p>
      </div>

      {overview.isError ? (
        <ErrorState title="Could not load the reports overview" error={overview.error} onRetry={() => void overview.refetch()} />
      ) : !data ? (
        <OverviewSkeleton />
      ) : (
        <div className={`grid min-w-0 gap-5 transition-opacity motion-reduce:transition-none ${overview.isPlaceholderData ? "opacity-60" : ""}`}>
          {flowData ? (
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {visibleFlows.map((flow) => <Kpi key={flow} data={flowData} flow={flow} />)}
            </div>
          ) : null}

          {flowData || (canSeeQueues && !season?.archive) ? (
            <div className="grid gap-4 lg:grid-cols-3">
              {flowData ? <FlowChart data={flowData} bucket={data.range.bucket} visibleFlows={visibleFlows} /> : null}
              {canSeeQueues && !season?.archive ? <PipelineCard data={data.pipeline!} /> : null}
            </div>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-2">
            {data.teams?.jogadi ? <OutputList rows={data.teams.jogadi} title="Stitching output" description="Good pieces received by team or karigar in this period" href={reportHref("jogadi-work")} /> : null}
            {data.teams?.packing ? <OutputList rows={data.teams.packing} title="Packing output" description="Pieces packed by team or packer in this period" href="/packing?tab=entries" actionLabel="Packing entries" /> : null}
            {data.rejects ? (
              <section className="grid content-start gap-4 rounded-xl border bg-card p-4 shadow-xs sm:p-5" aria-labelledby="quality-summary-title">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 id="quality-summary-title" className="text-base font-semibold">Quality in this period</h2>
                    <p className="mt-1 text-[13px] text-muted-foreground">Posted stitching receipts, within the selected dates</p>
                  </div>
                  <RotateCcw className="size-5 text-muted-foreground" aria-hidden />
                </div>
                <dl className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-muted/60 p-3">
                    <dt className="text-xs text-muted-foreground">Rejected</dt>
                    <dd className="mt-1 text-xl font-semibold tabular-nums">{data.rejects.rejected.toLocaleString("en-IN")} pcs</dd>
                  </div>
                  <div className="rounded-lg bg-muted/60 p-3">
                    <dt className="text-xs text-muted-foreground">Sent to rework</dt>
                    <dd className="mt-1 text-xl font-semibold tabular-nums">{data.rejects.sentToRework.toLocaleString("en-IN")} pcs</dd>
                  </div>
                </dl>
                <Link href={reportHref("rework-reject")} className="text-[13px] font-medium text-link underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2">Open rework & reject report</Link>
              </section>
            ) : null}
            {data.fabric ? (
              <section className="grid content-start gap-4 rounded-xl border bg-card p-4 shadow-xs sm:p-5" aria-labelledby="stock-alerts-title">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 id="stock-alerts-title" className="text-base font-semibold">Fabric stock alerts</h2>
                    <p className="mt-1 text-[13px] text-muted-foreground">At or below the reorder level, across current stock</p>
                  </div>
                  <AlertTriangle className="size-5 text-warning" aria-hidden />
                </div>
                {lowStock.length === 0 ? (
                  <p className="rounded-lg bg-success-soft px-3 py-2 text-[13px] text-success">No fabric is at or below its reorder level.</p>
                ) : (
                  <ul className="divide-y">
                    {lowStock.slice(0, 5).map((fabric) => (
                      <li key={fabric.id} className="flex items-center justify-between gap-3 py-2.5 text-[13px] first:pt-0 last:pb-0">
                        <span className="min-w-0 truncate font-medium">{fabric.name}</span>
                        <span className="shrink-0 rounded-md bg-warning-soft px-2 py-1 font-semibold tabular-nums text-warning">{fabric.balance.toLocaleString("en-IN", { maximumFractionDigits: 3 })} {fabric.unit === "METER" ? "m" : "kg"}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <Link href={reportHref("fabric-stock")} className="text-[13px] font-medium text-link underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2">Open fabric stock report</Link>
              </section>
            ) : null}
          </div>

          {canSeeLots && lotProduction.data ? (
            <section className="grid gap-4 rounded-xl border bg-card p-4 shadow-xs sm:p-5" aria-labelledby="lot-production-title">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 id="lot-production-title" className="text-base font-semibold">Lot-wise production</h2>
                  <p className="mt-1 text-[13px] text-muted-foreground">Current progress across lots. These balances are separate from the activity period above.</p>
                </div>
                <Link href={reportHref("lot-production")} className="inline-flex min-h-9 items-center gap-1 text-[13px] font-medium text-link underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2">
                  Full report <ChevronRight className="size-4" aria-hidden />
                </Link>
              </div>
              <div className="grid min-w-0 gap-4 2xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.9fr)]">
                <div className="max-w-full overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[720px] text-[13px]">
                    <thead className="bg-surface-subtle text-left text-xs text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-3 py-2.5 font-medium">Lot</th>
                        <th scope="col" className="px-3 py-2.5 font-medium">Style / item</th>
                        <th scope="col" className="px-3 py-2.5 text-right font-medium">Cut</th>
                        <th scope="col" className="px-3 py-2.5 text-right font-medium">Good</th>
                        <th scope="col" className="px-3 py-2.5 text-right font-medium">Packed</th>
                        <th scope="col" className="px-3 py-2.5 text-right font-medium">Waiting to pack</th>
                        <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {lotProduction.data.rows.slice(0, 5).map((row, index) => (
                        <tr key={`${row.lot}-${index}`} className="hover:bg-muted/40">
                          <td className="whitespace-nowrap px-3 py-2.5 font-semibold">{row.lot ?? "—"}</td>
                          <td className="max-w-64 truncate px-3 py-2.5">{row.item ?? "—"}</td>
                          {(["cut", "good", "packed", "toPack"] as const).map((key) => (
                            <td key={key} className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{Number(row[key] ?? 0).toLocaleString("en-IN")}</td>
                          ))}
                          <td className="whitespace-nowrap px-3 py-2.5">{row.status ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t bg-muted/60 font-semibold">
                      <tr>
                        <td className="px-3 py-2.5" colSpan={2}>All lots</td>
                        {(["cut", "good", "packed", "toPack"] as const).map((key) => (
                          <td key={key} className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{Number(lotProduction.data.totals[key] ?? 0).toLocaleString("en-IN")}</td>
                        ))}
                        <td className="px-3 py-2.5">—</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <div className="min-w-0 rounded-lg bg-muted/30 p-3">
                  <h3 className="text-sm font-semibold">Recent lot progress</h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">Current quantities by stage. Good and packed are included in cut, so bars are comparisons, not additive parts.</p>
                  <LotProgressChart rows={lotProduction.data.rows} />
                </div>
              </div>
            </section>
          ) : null}
        </div>
      )}

      <section className="grid gap-4 border-t pt-5" aria-labelledby="report-categories-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="report-categories-title" className="text-xl font-semibold">Browse reports by area</h2>
            <p className="mt-1 text-[13px] text-muted-foreground">Open one workspace for each part of your operation.</p>
          </div>
          <SearchInput label="Find a report area" placeholder="Search an area or report…" value={find} onChange={setFind} className="w-full sm:w-72" />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shownGroups.map((group) => {
            const Icon = group.icon;

            return (
              <Link
                key={group.slug}
                href={categoryHref(group.slug)}
                className="group/category grid min-h-40 gap-4 rounded-xl border bg-card p-4 shadow-xs transition-colors hover:border-input hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 sm:p-5"
                aria-label={`Open ${group.name} reports, ${group.reports.length} available`}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary"><Icon className="size-5" aria-hidden /></span>
                  <ChevronRight className="mt-1 size-4 text-muted-foreground transition-transform group-hover/category:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
                </span>
                <span className="grid gap-1">
                  <span className="flex items-center gap-2 font-heading text-base font-semibold">{group.name}<span className="rounded-full bg-muted px-2 py-0.5 font-sans text-[11px] font-medium text-muted-foreground">{group.reports.length} {group.reports.length === 1 ? "report" : "reports"}</span></span>
                  <span className="text-[13px] leading-5 text-muted-foreground">{group.description}</span>
                  {find.trim() && group.matchCount < group.reports.length ? <span className="text-xs text-muted-foreground">{group.matchCount} matching {group.matchCount === 1 ? "report" : "reports"}</span> : null}
                </span>
              </Link>
            );
          })}
          {shownGroups.length === 0 ? <EmptyState icon={ClipboardList} title="No report area matches" description="Try another category or report name." /> : null}
        </div>
      </section>

      {!data && overview.isError ? <EmptyState icon={Boxes} title="The report catalog is still available" description="Use the report groups below while the overview is unavailable." /> : null}
    </div>
  );
}
