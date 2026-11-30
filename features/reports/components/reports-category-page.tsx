"use client";

import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight, Printer, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { EmptyState, ErrorState } from "@/components/states";
import { SearchInput } from "@/components/search-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { productionApi, productionKeys } from "@/features/production/api/production.api";
import { useSeason } from "@/features/seasons/season-context";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

import { formatReportCell, ReportTable } from "./report-table";
import { ReportCategoryChart } from "./report-category-chart";
import { filterReportRows, groupReports, reportCategoryHref, totalsForRows, type ReportCategory } from "../lib/report-categories";
import { rangeForPeriod, REPORT_PERIODS, shortReportDate, type ReportPeriod } from "../lib/report-period";
import { todayISO } from "@/features/fabric/lib/format";

import type { ReportData, ReportMeta } from "../reports.types";

function reportHref(meta: ReportMeta, filters: { from: string; to: string; lot: string }, seasonId: string | undefined): string {
  const params = new URLSearchParams({ report: meta.key });
  params.set("category", meta.group.toLocaleLowerCase());

  if (meta.dated) {
    params.set("from", filters.from);
    params.set("to", filters.to);
  }
  if (meta.dated && seasonId) params.set("seasonId", seasonId);
  if (meta.byLot && filters.lot) params.set("lot", filters.lot);

  return `/reports?${params.toString()}`;
}

function ReportSection({
  meta,
  data,
  loading,
  error,
  retry,
  search,
  href,
}: {
  meta: ReportMeta;
  data: ReportData | undefined;
  loading: boolean;
  error: Error | null;
  retry: () => void;
  search: string;
  href: string;
}) {
  const rows = useMemo(() => data ? filterReportRows(data.rows, data.columns, search) : [], [data, search]);
  const totals = useMemo(() => data ? totalsForRows(data.columns, rows) : {}, [data, rows]);
  const totalColumns = data?.columns.filter((column) => column.total) ?? [];
  const stats = totalColumns
    .filter((column) => column.type === "money" || !data?.columns.some((item) => item.key === "unit"))
    .sort((left, right) => {
      const priority = (label: string) => (/^total$/i.test(label) ? 3 : /balance|amount|value/i.test(label) ? 2 : 0);
      return priority(right.label) - priority(left.label);
    })
    .slice(0, 4);

  return (
    <section className="grid min-w-0 gap-4 rounded-xl border bg-card p-4 shadow-xs sm:p-5" aria-labelledby={`report-${meta.key}-title`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={`report-${meta.key}-title`} className="font-heading text-base font-semibold">{meta.title}</h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {loading ? "Loading" : data ? `${rows.length.toLocaleString("en-IN")} ${rows.length === 1 ? "row" : "rows"}` : "Report"}
            </span>
          </div>
          <p className="mt-1 text-[13px] leading-5 text-muted-foreground">{meta.description}</p>
        </div>
        <Link
          href={href}
          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-link underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          aria-label={`Open print and CSV options for ${meta.title}`}
        >
          Report tools <ChevronRight className="size-4" aria-hidden />
        </Link>
      </header>

      {loading ? (
        <div className="grid gap-2" aria-busy="true" aria-label={`Loading ${meta.title}`}>
          <Skeleton className="h-16" />
          <Skeleton className="h-40" />
        </div>
      ) : error ? (
        <ErrorState title={`Could not load ${meta.title.toLocaleLowerCase()}`} error={error} onRetry={retry} />
      ) : data && data.rows.length === 0 ? (
        <EmptyState icon={Search} title="No rows for these filters" description="Try a longer date range or another lot." />
      ) : data && rows.length === 0 ? (
        <EmptyState icon={Search} title="No rows match this search" description="Clear the category search to see all rows in this report." />
      ) : data ? (
        <>
          {stats.length > 0 ? (
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {stats.map((column) => (
                <div key={column.key} className="min-w-0 rounded-lg bg-muted/50 p-3">
                  <dt className="truncate text-xs text-muted-foreground">{column.label}</dt>
                  <dd className="mt-1 truncate text-base font-semibold tabular-nums">{formatReportCell(column, totals[column.key] ?? 0)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          <ReportTable data={{ ...data, rows, totals }} totalLabel={search.trim() ? "Matching total" : "Total"} />
        </>
      ) : null}
    </section>
  );
}

export function ReportsCategoryPage({ category, allReports }: { category: ReportCategory; allReports: ReportMeta[] }) {
  const { filters, setFilters } = useUrlFilters(["report", "category", "period", "from", "to", "lot"]);
  const season = useSeason();
  const currentUser = useCurrentUser();
  const fallback: ReportPeriod = season?.archive ? "season" : "30";
  const period = (REPORT_PERIODS.some((item) => item.value === filters.period) ? filters.period : fallback) as ReportPeriod;
  const range = rangeForPeriod(period, filters.from, filters.to, season?.range ?? null);
  const seasonId = period === "season" || season?.archive ? season?.season?.id : undefined;
  const dated = category.reports.some((meta) => meta.dated);
  const byLot = category.reports.some((meta) => meta.byLot);
  const canFilterByLot = Boolean(currentUser.data?.permissions.includes("production.view"));
  const showLotFilter = byLot && canFilterByLot;
  const lots = useQuery({
    queryKey: productionKeys.lots({ page: 1, pageSize: 100 }),
    queryFn: ({ signal }) => productionApi.lots({ page: 1, pageSize: 100 }, signal),
    enabled: showLotFilter,
    staleTime: 30_000,
  });
  const [search, setSearch] = useState("");

  const queries = useQueries({
    queries: category.reports.map((meta) => {
      const params = {
        ...(meta.dated ? range : {}),
        ...(meta.dated && seasonId ? { seasonId } : {}),
        ...(showLotFilter && meta.byLot && filters.lot ? { lotId: filters.lot } : {}),
      };

      return {
        queryKey: ["reports", meta.key, params],
        queryFn: ({ signal }: { signal: AbortSignal }) => unwrap(api.get<ApiSuccess<ReportData>>(`/reports/${meta.key}`, { params, signal })),
        placeholderData: keepPreviousData,
        staleTime: 30_000,
      };
    }),
  });
  const categories = useMemo(() => groupReports(allReports), [allReports]);
  const currentReports = queries.filter((query) => query.data && !query.isPlaceholderData);
  const reportsWithRows = currentReports.filter((query) => query.data?.rows.length);
  const visibleRows = currentReports.reduce((sum, query) => sum + (query.data ? filterReportRows(query.data.rows, query.data.columns, search).length : 0), 0);
  const reportsUpdating = queries.some((query) => query.isPending || query.isPlaceholderData);
  const resetFilters = Boolean(filters.period || filters.from || filters.to || filters.lot);

  const setPeriod = (value: ReportPeriod) => {
    if (value === "custom") {
      setFilters({ period: value, from: range.from, to: range.to });
      return;
    }
    setFilters({ period: value === fallback ? "" : value, from: "", to: "" });
  };

  const navFilters = {
    period: period === fallback ? "" : period,
    from: period === "custom" ? range.from : "",
    to: period === "custom" ? range.to : "",
  };

  return (
    <div className="grid min-w-0 gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Link href="/reports" className="mb-2 inline-flex min-h-9 items-center gap-1 rounded-md pr-2 text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
            <ArrowLeft className="size-4" aria-hidden /> Reports overview
          </Link>
          <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">{category.name} reports</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{category.description} {category.reports.length} available {category.reports.length === 1 ? "report" : "reports"} are collected below.</p>
        </div>
        <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
          <Printer aria-hidden /> Print {category.name.toLowerCase()} reports
        </Button>
      </header>

      {categories.length > 1 ? (
        <nav aria-label="Report areas" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 print:hidden">
          {categories.map((item) => (
            <Link
              key={item.slug}
              href={reportCategoryHref(item.slug, {
                ...navFilters,
                lot: showLotFilter && item.reports.some((meta) => meta.byLot) ? filters.lot : "",
              })}
              aria-current={item.slug === category.slug ? "page" : undefined}
              className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-ring ${item.slug === category.slug ? "border-primary bg-primary-soft text-primary" : "bg-card text-muted-foreground hover:bg-accent"}`}
            >
              <item.icon className="size-4" aria-hidden /> {item.name}<span className="text-xs opacity-75">{item.reports.length}</span>
            </Link>
          ))}
        </nav>
      ) : null}

      <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border bg-card p-3 print:hidden">
        {dated ? (
          <>
            <SegmentedControl
              aria-label="Report date range"
              value={period}
              onValueChange={(value) => setPeriod(value as ReportPeriod)}
              options={REPORT_PERIODS.filter((item) => item.value !== "season" || season?.range)}
            />
            {period === "custom" ? (
              <span className="flex flex-wrap items-center gap-1.5">
                <Input type="date" aria-label="From" className="h-9 w-36 bg-card" value={range.from} max={range.to} onChange={(event) => event.target.value && setFilters({ from: event.target.value })} />
                <span className="text-[13px] text-muted-foreground">to</span>
                <Input type="date" aria-label="To" className="h-9 w-36 bg-card" value={range.to} min={range.from} max={todayISO()} onChange={(event) => event.target.value && setFilters({ to: event.target.value })} />
              </span>
            ) : null}
          </>
        ) : null}
        {showLotFilter ? (
          <Select
            items={[{ value: "", label: "All lots" }, ...(lots.data?.lots ?? []).map((lot) => ({ value: lot.id, label: lot.lotNumber }))]}
            value={filters.lot}
            onValueChange={(value) => setFilters({ lot: value ?? "" })}
          >
            <SelectTrigger className="w-44 bg-card" aria-label="Lot">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All lots</SelectItem>
              {(lots.data?.lots ?? []).map((lot) => <SelectItem key={lot.id} value={lot.id} description={lot.article.name}>{lot.lotNumber}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : null}
        {resetFilters ? <Button variant="ghost" size="sm" onClick={() => setFilters({ period: "", from: "", to: "", lot: "" })}>Reset filters</Button> : null}
        {byLot && !canFilterByLot ? <span className="text-xs text-muted-foreground">Lot filtering needs production access.</span> : null}
        <span className="ml-auto text-xs text-muted-foreground tabular-nums" aria-live="polite">
          {dated ? `${shortReportDate(range.from)} – ${shortReportDate(range.to)}` : "Current balances"}
          {dated && season?.season && (period === "season" || season.archive) ? ` · ${season.season.name}` : ""}
        </span>
      </div>

      {dated && category.reports.some((meta) => !meta.dated) ? (
        <p className="-mt-3 text-xs leading-5 text-muted-foreground">The date range applies to activity reports. Current stock and balance reports show today&apos;s position.</p>
      ) : null}
      {showLotFilter ? <p className="-mt-3 text-xs leading-5 text-muted-foreground">Lot selection applies to reports that track production by lot.</p> : null}

      <section className="grid gap-3" aria-label={`${category.name} report summary`}>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-card p-4">
            <dt className="text-[13px] text-muted-foreground">Reports in this area</dt>
            <dd className="mt-1 font-heading text-2xl font-semibold tabular-nums">{category.reports.length}</dd>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <dt className="text-[13px] text-muted-foreground">Rows across reports</dt>
            <dd className="mt-1 font-heading text-2xl font-semibold tabular-nums">{reportsUpdating ? "—" : visibleRows.toLocaleString("en-IN")}</dd>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <dt className="text-[13px] text-muted-foreground">Reports with results</dt>
            <dd className="mt-1 font-heading text-2xl font-semibold tabular-nums">{reportsUpdating ? "—" : reportsWithRows.length}</dd>
          </div>
        </dl>
        <SearchInput label={`Search ${category.name.toLowerCase()} report rows`} placeholder={`Search ${category.name.toLowerCase()} data…`} value={search} onChange={setSearch} className="w-full sm:max-w-sm" />
      </section>

      <ReportCategoryChart category={category.slug} reports={queries.map((query) => query.isPlaceholderData ? undefined : query.data)} search={search} />

      <div className="grid min-w-0 gap-4">
        {category.reports.map((meta, index) => {
          const query = queries[index]!;
          const params = {
            from: range.from,
            to: range.to,
            lot: showLotFilter ? filters.lot : "",
          };
          const detail = reportHref(meta, params, seasonId);

          return (
            <ReportSection
              key={meta.key}
              meta={meta}
              data={query.data}
              loading={query.isLoading || query.isPlaceholderData}
              error={query.error instanceof Error ? query.error : query.error ? new Error("Report request failed") : null}
              retry={() => void query.refetch()}
              search={search}
              href={detail}
            />
          );
        })}
      </div>
    </div>
  );
}
