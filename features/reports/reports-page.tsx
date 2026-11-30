"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ChartNoAxesCombined,
  Download,
  Loader2,
  Printer,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Page } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { formatDate, todayISO } from "@/features/fabric/lib/format";
import { useLots } from "@/features/production/hooks/use-production";
import { useSettings } from "@/features/settings/settings.api";
import { useSeason } from "@/features/seasons/season-context";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { api, ApiError, unwrap, type ApiSuccess } from "@/lib/api-client";
import { downloadServerCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";

import { ReportsOverview } from "./components/reports-overview";
import { ReportTable } from "./components/report-table";
import { ReportsCategoryPage } from "./components/reports-category-page";
import { reportCategoryBySlug } from "./lib/report-categories";
import type { ReportData, ReportMeta } from "./reports.types";

// Mirrors md_backend/src/modules/reports: every report is computed live from posted records.

const monthStart = () => `${todayISO().slice(0, 8)}01`;

const PRESETS = [
  { value: "month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "90", label: "Last 90 days" },
  { value: "year", label: "This year" },
] as const;

function presetRange(preset: string): { from: string; to: string } {
  const today = todayISO();
  const [year = 2000, month = 1] = today.split("-").map(Number);

  if (preset === "last-month") {
    const first = new Date(Date.UTC(year, month - 2, 1));
    const last = new Date(Date.UTC(year, month - 1, 0));

    return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
  }

  if (preset === "90") {
    const from = new Date(`${today}T00:00:00Z`);

    from.setUTCDate(from.getUTCDate() - 89);

    return { from: from.toISOString().slice(0, 10), to: today };
  }

  if (preset === "year") return { from: `${year}-01-01`, to: today };

  return { from: monthStart(), to: today };
}

/** The preset the range matches, so the picker shows it; anything else is "custom". */
const presetOf = (from: string, to: string) =>
  PRESETS.find((preset) => {
    const range = presetRange(preset.value);

    return range.from === from && range.to === to;
  })?.value ?? "custom";

/** Opens a report (or the catalog) as a new history entry, so Back returns to where you were. */
function openReport(key: string | null, category?: string) {
  const next = key || category ? new URLSearchParams(window.location.search) : new URLSearchParams();

  if (key) {
    next.set("report", key);
  } else if (category) {
    next.delete("report");
    next.set("category", category);
  }

  window.history.pushState(null, "", next.size ? `?${next.toString()}` : window.location.pathname);
}

function ReportView({ meta, reports, category }: { meta: ReportMeta; reports: ReportMeta[]; category?: string }) {
  const settings = useSettings();
  const url = useUrlFilters(["report", "from", "to", "lot"]);
  const [exporting, setExporting] = useState(false);
  const season = useSeason();
  const seasonRange = season?.range ?? null;
  // A past season opens on its own dates; otherwise this month.
  const from = url.filters.from || (season?.archive && seasonRange ? seasonRange.from : monthStart());
  const to = url.filters.to || (season?.archive && seasonRange ? seasonRange.to : todayISO());
  const period = seasonRange && from === seasonRange.from && to === seasonRange.to ? "season" : presetOf(from, to);
  const params: Record<string, string> = {
    ...(meta.dated ? { from, to } : {}),
    ...(meta.dated && season?.season && (period === "season" || season.archive) ? { seasonId: season.season.id } : {}),
    ...(meta.byLot && url.filters.lot ? { lotId: url.filters.lot } : {}),
  };
  const report = useQuery({
    queryKey: ["reports", meta.key, params],
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<ReportData>>(`/reports/${meta.key}`, { params, signal })),
  });
  const lots = useLots({ page: 1, pageSize: 100 });
  const lotName = lots.data?.lots.find((lot) => lot.id === url.filters.lot)?.lotNumber;
  const groups = [...new Set(reports.map((item) => item.group))];
  const rows = report.data?.rows.length ?? 0;
  const filtered = (meta.byLot && Boolean(url.filters.lot)) || (meta.dated && presetOf(from, to) !== "month");

  const exportCsv = async () => {
    setExporting(true);

    try {
      await downloadServerCsv(`/reports/${meta.key}/export`, params);
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Could not export the report.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      {/* Printed header: the company and what the report covers. */}
      <div className="hidden border-b pb-2 print:block">
        <p className="text-lg font-bold">{settings.data?.companyName}</p>
        <p className="text-xs">{[settings.data?.address, settings.data?.phone].filter(Boolean).join(" · ")}</p>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2.5 w-fit text-muted-foreground print:hidden"
            onClick={() => openReport(null, category)}
          >
            <ArrowLeft aria-hidden />
            {category ? "Back to reports area" : "All report areas"}
          </Button>
          <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">{meta.title}</h1>
          <p className="text-[13px] text-muted-foreground">
            {meta.description}
            {meta.dated ? ` ${formatDate(from)} – ${formatDate(to)}.` : " As of today."}
            {lotName && meta.byLot ? ` Lot ${lotName}.` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Select
            items={reports.map((item) => ({ value: item.key, label: item.title }))}
            value={meta.key}
            onValueChange={(value) => value && value !== meta.key && openReport(value)}
          >
            <SelectTrigger aria-label="Switch report" className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {groups.map((group) => (
                <SelectGroup key={group}>
                  <SelectLabel>{group}</SelectLabel>
                  {reports
                    .filter((item) => item.group === group)
                    .map((item) => (
                      <SelectItem key={item.key} value={item.key}>
                        {item.title}
                      </SelectItem>
                    ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={() => window.print()} disabled={rows === 0}>
            <Printer aria-hidden />
            Print
          </Button>
          <Button variant="outline" onClick={() => void exportCsv()} disabled={rows === 0 || exporting}>
            {exporting ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
            Export CSV
          </Button>
        </div>
      </div>

      {/* Filters above the table, as on every list. */}
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {meta.dated ? (
            <>
              <Select
                items={[
                  ...PRESETS,
                  ...(seasonRange ? [{ value: "season", label: "Whole season" }] : []),
                  { value: "custom", label: "Custom dates" },
                ]}
                value={period}
                onValueChange={(value) =>
                  value === "season" && seasonRange
                    ? url.setFilters(seasonRange)
                    : value && value !== "custom" && url.setFilters(presetRange(value))
                }
              >
                <SelectTrigger className="w-40 bg-card" aria-label="Period">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRESETS.map((preset) => (
                    <SelectItem key={preset.value} value={preset.value}>
                      {preset.label}
                    </SelectItem>
                  ))}
                  {seasonRange ? <SelectItem value="season">Whole season</SelectItem> : null}
                  <SelectItem value="custom" disabled>
                    Custom dates
                  </SelectItem>
                </SelectContent>
              </Select>
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  aria-label="From"
                  className="w-38 bg-card"
                  max={to}
                  value={from}
                  onChange={(event) => event.target.value && url.setFilters({ from: event.target.value })}
                />
                <span className="text-[13px] text-muted-foreground">to</span>
                <Input
                  type="date"
                  aria-label="To"
                  className="w-38 bg-card"
                  min={from}
                  max={todayISO()}
                  value={to}
                  onChange={(event) => event.target.value && url.setFilters({ to: event.target.value })}
                />
              </div>
            </>
          ) : null}
          {meta.byLot ? (
            <Select
              items={[
                { value: "", label: "All lots" },
                ...(lots.data?.lots ?? []).map((lot) => ({ value: lot.id, label: lot.lotNumber })),
              ]}
              value={url.filters.lot}
              onValueChange={(value) => url.setFilters({ lot: value ?? "" })}
            >
              <SelectTrigger className="w-44 bg-card" aria-label="Lot">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">All lots</SelectItem>
                {(lots.data?.lots ?? []).map((lot) => (
                  <SelectItem key={lot.id} value={lot.id} description={lot.article.name}>
                    {lot.lotNumber}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          {filtered ? (
            <Button variant="ghost" size="sm" onClick={() => url.setFilters({ from: "", to: "", lot: "" })}>
              Reset
            </Button>
          ) : null}
          {!meta.dated && !meta.byLot ? (
            <span className="text-[13px] text-muted-foreground">Balances as of today.</span>
          ) : null}
          <span className="ml-auto flex items-center gap-1.5 text-[13px] text-muted-foreground tabular-nums">
            {report.isFetching && report.data ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
            {report.data ? `${rows.toLocaleString("en-IN")} ${rows === 1 ? "row" : "rows"}` : ""}
          </span>
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs print:overflow-visible print:border-0 print:shadow-none">
          {report.isError ? (
            <ErrorState title="Could not run this report" error={report.error} onRetry={() => void report.refetch()} />
          ) : !report.data ? (
            <div className="grid gap-2 p-4" aria-busy>
              {Array.from({ length: 6 }, (_, index) => (
                <Skeleton key={index} className="h-8" />
              ))}
            </div>
          ) : rows === 0 ? (
            <EmptyState
              icon={ChartNoAxesCombined}
              title="Nothing for these filters"
              description={meta.dated ? "Try a longer period or another lot." : "Try another lot."}
            />
          ) : (
            <div className={cn("transition-opacity", report.isFetching && "opacity-60")}>
              <ReportTable data={report.data} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Reports() {
  const url = useUrlFilters(["report", "category"]);
  const catalog = useQuery({
    queryKey: ["reports", "catalog"],
    queryFn: async ({ signal }) =>
      (await unwrap(api.get<ApiSuccess<{ reports: ReportMeta[] }>>("/reports", { signal }))).reports,
    staleTime: 10 * 60_000,
  });

  if (catalog.isError) {
    return <ErrorState title="Could not load reports" error={catalog.error} onRetry={() => void catalog.refetch()} />;
  }

  if (!catalog.data) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy>
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-20" />
        ))}
      </div>
    );
  }

  if (catalog.data.length === 0) {
    return (
      <EmptyState
        icon={ChartNoAxesCombined}
        title="No reports for you yet"
        description="Ask the owner for the rights to the areas you need."
      />
    );
  }

  const meta = catalog.data.find((report) => report.key === url.filters.report);
  const category = reportCategoryBySlug(catalog.data, url.filters.category);

  if (meta) return <ReportView key={meta.key} meta={meta} reports={catalog.data} category={category?.slug} />;
  if (category) return <ReportsCategoryPage key={category.slug} category={category} allReports={catalog.data} />;

  return <ReportsOverview reports={catalog.data} />;
}

export function ReportsPage() {
  return (
    <RequirePermission permission="reports.view" title="Reports">
      <Page
        title="Reports"
        description="Worked out live from the same records the screens use. Print or export any of them."
        showPageHeading={false}
      >
        <Reports />
      </Page>
    </RequirePermission>
  );
}
