"use client";

import { Calculator, CircleHelp, IndianRupee, Layers, Lock, PackageCheck, Plus, Shirt } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { Page } from "@/components/page-header";
import { StatCard, StatCardSkeleton } from "@/components/stat-card";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { RowMenuItems } from "@/components/row-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { formatDate } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";
import { cn } from "@/lib/utils";
import { CarriedChip } from "@/features/seasons/carried-chip";
import { useSeason } from "@/features/seasons/season-context";

import { CostBreakdown, MonthlyCostChart } from "./cost-charts";
import { useCostLots, useCostOverview, type LotCostSummary, type LotStatus } from "./costing.api";

const n = (value: number) => value.toLocaleString("en-IN");

export const STATUS: Record<LotStatus, { label: string; tone: "neutral" | "info" | "success" | "danger" }> = {
  DRAFT: { label: "Not cut yet", tone: "neutral" },
  ACTIVE: { label: "In production", tone: "info" },
  COMPLETED: { label: "Completed", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "danger" },
};

/** Status tabs: each sets the status filter that the table, stats and charts all share. */
const TABS = [
  { value: "", label: "All lots", statuses: ["DRAFT", "ACTIVE", "COMPLETED"] },
  { value: "DRAFT,ACTIVE", label: "In production", statuses: ["DRAFT", "ACTIVE"] },
  { value: "COMPLETED", label: "Completed", statuses: ["COMPLETED"] },
  { value: "CANCELLED", label: "Cancelled", statuses: ["CANCELLED"] },
] as const;

const columns: DataColumn<LotCostSummary>[] = [
  {
    id: "lot",
    header: "Lot",
    hideable: false,
    sortable: true,
    filter: { type: "text", placeholder: "Lot, item or code" },
    skeleton: { sub: true, width: "w-28" },
    cell: (lot) => (
      <>
        <p className="font-semibold">{lot.lotNumber}</p>
        <p className="max-w-56 truncate text-xs text-muted-foreground">{lot.article.name}</p>
      </>
    ),
  },
  {
    id: "source",
    header: "Made from",
    className: "hidden xl:table-cell",
    filter: {
      type: "enum",
      options: [
        { value: "CUTTING", label: "Cutting" },
        { value: "WASTAGE", label: "Wastage" },
      ],
    },
    skeleton: { width: "w-20" },
    cell: (lot) =>
      lot.source === "WASTAGE" ? (
        <StatusChip tone="neutral">Wastage</StatusChip>
      ) : (
        <span className="text-muted-foreground">{lot.fabricName}</span>
      ),
  },
  {
    id: "date",
    header: "Date",
    className: "hidden lg:table-cell",
    sortable: true,
    filter: { type: "date" },
    season: true,
    carried: true,
    skeleton: { width: "w-20" },
    cell: (lot) => (
      <>
        <span className="block whitespace-nowrap text-muted-foreground">{formatDate(lot.productionDate)}</span>
        <CarriedChip date={lot.productionDate} />
      </>
    ),
  },
  {
    id: "status",
    header: "Status",
    filter: {
      type: "enum",
      options: (Object.keys(STATUS) as LotStatus[]).map((value) => ({ value, label: STATUS[value].label })),
    },
    skeleton: { width: "w-20" },
    cell: (lot) => <StatusChip tone={STATUS[lot.status].tone}>{STATUS[lot.status].label}</StatusChip>,
  },
  {
    id: "packed",
    header: "Packed",
    align: "right",
    className: "hidden sm:table-cell",
    sortable: true,
    filter: { type: "number", unit: "pcs" },
    skeleton: { sub: true, width: "w-12" },
    cell: (lot) => (
      <>
        <p className="font-medium">{n(lot.pieces.packed)}</p>
        <p className="text-xs text-muted-foreground">of {n(lot.pieces.good)} Good</p>
      </>
    ),
  },
  {
    id: "fabric",
    header: "Fabric",
    align: "right",
    className: "hidden md:table-cell",
    sortable: true,
    filter: { type: "number", unit: "Rs" },
    skeleton: { width: "w-16" },
    cell: (lot) => moneyText(lot.split.fabric),
  },
  {
    id: "labour",
    header: "Labour",
    align: "right",
    className: "hidden md:table-cell",
    sortable: true,
    filter: { type: "number", unit: "Rs" },
    skeleton: { width: "w-16" },
    cell: (lot) => moneyText(lot.split.labour),
  },
  {
    id: "other",
    header: "Added",
    align: "right",
    className: "hidden lg:table-cell",
    sortable: true,
    filter: { type: "number", unit: "Rs" },
    skeleton: { width: "w-14" },
    cell: (lot) =>
      Number(lot.split.other) === 0 ? <span className="text-muted-foreground">—</span> : moneyText(lot.split.other),
  },
  {
    id: "total",
    header: "Total cost",
    align: "right",
    sortable: true,
    filter: { type: "number", unit: "Rs" },
    skeleton: { width: "w-20" },
    cell: (lot) => <span className="font-semibold">{moneyText(lot.total)}</span>,
  },
  {
    id: "perPiece",
    header: "Per piece",
    align: "right",
    sortable: true,
    filter: { type: "number", unit: "Rs" },
    skeleton: { sub: true, width: "w-16" },
    cell: (lot) =>
      lot.perPiece === null ? (
        <span className="text-xs text-muted-foreground">Nothing packed</span>
      ) : (
        <>
          <p className="font-semibold">{moneyText(lot.perPiece)}</p>
          <p className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
            {lot.final ? (
              <>
                <Lock className="size-3" aria-hidden /> Final
              </>
            ) : (
              "Provisional"
            )}
          </p>
        </>
      ),
  },
];

const STEPS = [
  [
    "Costs add up by themselves",
    "Fabric when cutting is finalized, cutting pay, stitching pay for Good pieces and packing pay all post to the lot automatically.",
  ],
  ["Add what they don't cover", "Open a lot and use Add cost for accessories, printing or washing and other costs."],
  [
    "Complete the lot",
    "When its work is done, Complete it: the cost per piece (total ÷ packed pieces) becomes final, and nothing more posts to it until it is reopened.",
  ],
] as const;

/** Three steps that explain the page to someone new to it. */
function HowItWorks() {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>
        <CircleHelp aria-hidden />
        How costing works
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] gap-3 p-4 text-[13px]">
        <p className="font-semibold">How a lot&apos;s cost is worked out</p>
        <ol className="grid gap-3">
          {STEPS.map(([title, text], index) => (
            <li key={title} className="flex gap-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
                {index + 1}
              </span>
              <span>
                <span className="font-medium">{title}</span>
                <span className="block text-muted-foreground">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </PopoverContent>
    </Popover>
  );
}

export function Panel({
  title,
  description,
  action,
  className,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("grid content-start gap-4 rounded-xl border bg-card p-4 shadow-xs sm:p-5", className)}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Every lot's cost: stats and charts on top, then the lots, all following one set of filters. */
export function CostingPage() {
  const season = useSeason();
  const router = useRouter();
  const search = useSearchParams();
  const table = useDataTableState(columns);
  const lots = useCostLots({ ...table.params, page: table.page, pageSize: table.pageSize });
  const overview = useCostOverview(table.params);
  const data = overview.data;
  const tab = TABS.find((item) => item.value === (table.filters.status ?? ""))?.value ?? "custom";
  const legacyLot = search.get("lot");

  // Older links (?lot=…) open that lot's cost sheet.
  useEffect(() => {
    if (legacyLot) router.replace(`/costing/${legacyLot}`);
  }, [legacyLot, router]);

  const open = (lot: LotCostSummary) => router.push(`/costing/${lot.id}`);
  const packedLots = data ? data.lots - data.unpacked : 0;

  return (
    <RequirePermission permission="costing.view" title="Costing">
      <Page
        title="Costing"
        description="What every lot cost to make: fabric, labour and added costs, and the cost of each packed piece."
        actions={<HowItWorks />}
      >
        <div className="grid gap-6">
          {season?.archive ? (
            <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
              Costs and piece counts are shown at season close. Lot status and final or provisional labels show the lot’s current status.
            </p>
          ) : null}
          <Tabs value={tab} onValueChange={(value) => table.setFilters({ status: String(value) })}>
            <TabsList className="max-w-full overflow-x-auto">
              {TABS.map((item) => (
                <TabsTrigger key={item.label} value={item.value}>
                  {item.label}
                  {data ? (
                    <span className="ml-0.5 rounded-full bg-current/10 px-1.5 text-[11px] tabular-nums">
                      {n(item.statuses.reduce((sum, value) => sum + (data.statuses[value] ?? 0), 0))}
                    </span>
                  ) : null}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          {overview.isError ? null : !data ? (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => (
                <StatCardSkeleton key={index} />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard
                label="Total cost"
                icon={IndianRupee}
                value={moneyText(data.totalCost)}
                context={`${n(data.lots)} ${data.lots === 1 ? "lot" : "lots"}`}
              />
              <StatCard
                label="Avg cost per piece"
                icon={Calculator}
                value={data.avgPerPiece === null ? "—" : moneyText(data.avgPerPiece)}
                context={
                  data.avgPerPiece === null
                    ? "Shown once pieces are packed"
                    : `Over ${n(packedLots)} ${packedLots === 1 ? "lot" : "lots"} with packed pieces`
                }
              />
              <StatCard
                label="Packed pieces"
                icon={PackageCheck}
                value={n(data.pieces.packed)}
                context={`${n(data.pieces.cut)} cut · ${n(data.pieces.good)} Good`}
              />
              <StatCard
                label="Final costs"
                icon={Layers}
                value={`${n(data.completed)} of ${n(data.lots)}`}
                tone={data.provisional > 0 ? "warning" : data.lots > 0 ? "success" : "default"}
                context={
                  data.provisional > 0
                    ? `${n(data.provisional)} still provisional`
                    : data.lots > 0
                      ? "Every lot is completed"
                      : "No lots"
                }
              />
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
            <Panel
              title="Cost by month"
              description="Cost posted each month over the last 12 months, for the lots below."
              className="xl:col-span-3"
            >
              {data ? <MonthlyCostChart trend={data.trend} calendar={data.calendar} /> : <Skeleton className="h-[19rem]" />}
            </Panel>
            <Panel
              title="Where the money goes"
              description={data ? `Share of ${moneyText(data.totalCost)} by kind of cost.` : undefined}
              className="xl:col-span-2"
            >
              {data ? <CostBreakdown groups={data.groups} total={data.totalCost} /> : <Skeleton className="h-64" />}
            </Panel>
          </div>

          <section className="grid gap-3" aria-labelledby="costing-lots">
            <div>
              <h2 id="costing-lots" className="text-[15px] font-semibold">
                Lots
              </h2>
              <p className="text-xs text-muted-foreground">Open a lot to see every cost line, add costs or complete it.</p>
            </div>
            <DataTable
              id="costing-lots"
              columns={columns}
              rows={lots.data?.lots}
              rowId={(lot) => lot.id}
              total={lots.data?.total}
              state={table}
              isFetching={lots.isFetching}
              isPlaceholderData={lots.isPlaceholderData}
              error={lots.error}
              onRetry={() => void lots.refetch()}
              searchLabel="Search lots"
              searchPlaceholder="Search lot, item or code…"
              isEmpty={Object.keys(table.params).length === 0}
              empty={{
                icon: Calculator,
                title: "No lots yet",
                description: "Lots appear here once cutting starts, with their costs as work is posted.",
              }}
              exportPath="/costing/lots/export"
              onRowClick={open}
              rowActions={(lot) => (
                <RowMenuItems
                  items={[
                    { group: "open", label: "Open cost sheet", onSelect: () => open(lot) },
                    { group: "goto", label: "Pieces in stitching", icon: Shirt, href: `/stitching?lotId=${lot.id}` },
                    {
                      group: "workflow",
                      label: "Add a cost",
                      icon: Plus,
                      href: `/costing/${lot.id}?do=add`,
                      hidden: lot.status !== "ACTIVE",
                    },
                  ]}
                />
              )}
            />
          </section>
        </div>
      </Page>
    </RequirePermission>
  );
}
