"use client";

import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ArchiveRestore,
  ArrowUpRight,
  ChevronRight,
  History,
  Layers,
  Package,
  ScrollText,
  Search,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { DeletedView } from "@/components/data-table/deleted-view";
import { EmptyState } from "@/components/states";
import { StatCard, StatCardSkeleton } from "@/components/stat-card";
import { StatusChip, type StatusTone } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RowMenuItems } from "@/components/row-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useSeason, useSeasonAsOf } from "@/features/seasons/season-context";
import { WastageRegister } from "@/features/wastage/wastage-register";

import { useFabric, useFabricList, useFabricOptions, useMovements } from "../hooks/use-fabric";
import {
  formatDate,
  formatMoney,
  formatNumber,
  formatQty,
  inwardNumber,
  MOVEMENT_LABEL,
  stockState,
  UNIT_LABEL,
  UNIT_NAME,
} from "../lib/format";
import type { Fabric, FabricUnit, Movement, MovementPage, MovementType } from "../types/fabric.types";
import { FabricCombobox } from "./fabric-combobox";
import { FabricPage } from "./fabric-page";

const TYPE_TONE: Record<MovementType, StatusTone> = {
  PURCHASE_IN: "success",
  PURCHASE_REVERSAL: "danger",
  ADJUSTMENT_IN: "info",
  ADJUSTMENT_OUT: "warning",
  CUTTING_ISSUE: "neutral",
  CUTTING_RETURN: "info",
};

function Reference({ movement }: { movement: Movement }) {
  const { inward } = movement;
  if (!inward) return <span className="line-clamp-2 whitespace-normal">{movement.reason ?? "—"}</span>;
  const number = inwardNumber(inward.number);
  return (
    <>
      <Link
        href={`/fabric/purchases?q=${number}`}
        onClick={(event) => event.stopPropagation()}
        className="font-mono text-xs text-link hover:underline"
      >
        {number}
      </Link>
      <p className="line-clamp-1 text-xs whitespace-normal text-muted-foreground">
        {movement.type === "PURCHASE_REVERSAL"
          ? movement.reason
          : [inward.invoiceRef, inward.supplier].filter(Boolean).join(" · ") || "Purchase"}
      </p>
    </>
  );
}

const COLUMNS: DataColumn<Movement>[] = [
  {
    id: "date",
    header: "Date",
    className: "hidden sm:table-cell",
    sortable: true,
    filter: { type: "date" },
    season: true,
    skeleton: { width: "w-20" },
    cell: (movement) => <span className="whitespace-nowrap text-muted-foreground">{formatDate(movement.date)}</span>,
  },
  {
    id: "type",
    header: "Movement",
    sortable: true,
    hideable: false,
    filter: {
      type: "enum",
      options: (Object.keys(MOVEMENT_LABEL) as MovementType[]).map((value) => ({
        value,
        label: MOVEMENT_LABEL[value],
      })),
    },
    skeleton: { width: "w-20" },
    cell: (movement) => (
      <>
        <StatusChip tone={TYPE_TONE[movement.type]}>{MOVEMENT_LABEL[movement.type]}</StatusChip>
        <p className="mt-1 text-xs text-muted-foreground sm:hidden">{formatDate(movement.date)}</p>
      </>
    ),
  },
  {
    id: "fabricName",
    header: "Fabric",
    sortable: true,
    filter: { type: "text", placeholder: "Name or code contains…" },
    skeleton: { sub: true, width: "w-24" },
    cell: (movement) => (
      <>
        <p className="font-medium">{movement.fabric.name}</p>
        <p className="text-xs text-muted-foreground">{movement.fabric.code}</p>
      </>
    ),
  },
  {
    id: "reference",
    header: "Reference",
    className: "hidden max-w-64 md:table-cell",
    skeleton: { sub: true, width: "w-16" },
    cell: (movement) => <Reference movement={movement} />,
  },
  {
    id: "qtyIn",
    header: "In",
    align: "right",
    className: "hidden sm:table-cell",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-10" },
    cell: (movement) =>
      movement.qtyIn ? (
        <span className="text-success">+{formatNumber(movement.qtyIn)}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    id: "qtyOut",
    header: "Out",
    align: "right",
    className: "hidden sm:table-cell",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-10" },
    cell: (movement) =>
      movement.qtyOut ? (
        <span className="text-destructive">−{formatNumber(movement.qtyOut)}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    // Phones: one signed quantity with the balance underneath, instead of In/Out/Balance.
    id: "qty",
    header: "Qty",
    align: "right",
    className: "sm:hidden",
    hideable: false,
    skeleton: { sub: true, width: "w-14" },
    cell: (movement) => (
      <span className={cn("whitespace-nowrap", movement.qtyIn ? "text-success" : "text-destructive")}>
        {movement.qtyIn ? "+" : "−"}
        {formatQty(movement.qtyIn || movement.qtyOut, movement.fabric.unit)}
        <span className="block text-xs text-muted-foreground">
          Bal. {formatQty(movement.balance, movement.fabric.unit)}
        </span>
      </span>
    ),
  },
  {
    id: "balance",
    header: "Balance",
    align: "right",
    className: "hidden sm:table-cell",
    skeleton: { width: "w-16" },
    cell: (movement) => (
      <span className="font-medium whitespace-nowrap">{formatQty(movement.balance, movement.fabric.unit)}</span>
    ),
  },
  {
    id: "createdBy",
    header: "By",
    className: "hidden xl:table-cell",
    sortable: true,
    filter: { type: "text", placeholder: "Name contains…" },
    skeleton: { width: "w-20" },
    cell: (movement) => <span className="text-muted-foreground">{movement.createdBy ?? "—"}</span>,
  },
];

const STOCK_TONE = { ok: "default", low: "warning", out: "danger" } as const;

/** "+120 kg · +40 m": one figure per unit present, since kilograms and metres never add up. */
function perUnit(byUnit: MovementPage["byUnit"], pick: "in" | "out", sign: string): string {
  const parts = (Object.keys(UNIT_LABEL) as FabricUnit[])
    .filter((unit) => byUnit[unit]?.[pick])
    .map((unit) => `${sign}${formatQty(byUnit[unit]![pick], unit)}`);
  return parts.length ? parts.join(" · ") : "0";
}

/**
 * The page's headline figures. One fabric: its stock movement over the period
 * (opening → received → issued → closing). All fabrics: activity under the
 * current filters plus today's stock value.
 */
function LedgerStats({
  fabricId,
  fabric,
  data,
  period,
  to,
  refreshing,
  failed,
}: {
  fabricId: string | undefined;
  fabric: Fabric | undefined;
  data: MovementPage | undefined;
  period: string;
  to: string | undefined;
  /** Figures still belong to the previous filters while new ones load. */
  refreshing: boolean;
  /** The ledger failed to load: the table shows the error and its retry; no figures to show. */
  failed: boolean;
}) {
  const grid = cn("stat-grid transition-opacity", refreshing && "opacity-60");
  const stock = useFabricList({ page: 1, pageSize: 1, ...useSeasonAsOf() }).data?.summary;
  if (failed && !data) return null;

  if (fabricId) {
    const summary = data?.summary;
    if (!fabric || !summary) return <StatsSkeleton label={`Movement summary, ${period}`} heading />;
    const state = stockState(fabric);
    const reorder =
      fabric.lowStockThreshold === null ? "" : ` · reorder at ${formatQty(fabric.lowStockThreshold, fabric.unit)}`;
    return (
      <section aria-label={`Movement summary, ${period}`} aria-busy={refreshing} className="grid gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 className="text-base font-semibold">{fabric.name}</h2>
          <span className="text-[13px] text-muted-foreground">
            {fabric.code} · {UNIT_NAME[fabric.unit]}
          </span>
          <Button variant="ghost" size="sm" className="ml-auto" render={<Link href={`/fabric/${fabric.id}`} />}>
            Open fabric
            <ArrowUpRight aria-hidden />
          </Button>
        </div>
        <div className={grid}>
          <StatCard label="Opening" icon={History} value={formatQty(summary.opening, fabric.unit)} context={period} />
          <StatCard
            label="Received"
            icon={ArrowDownToLine}
            value={summary.totalIn ? `+${formatQty(summary.totalIn, fabric.unit)}` : formatQty(0, fabric.unit)}
            context="Purchases, additions"
          />
          <StatCard
            label="Issued / reduced"
            icon={ArrowUpFromLine}
            value={summary.totalOut ? `−${formatQty(summary.totalOut, fabric.unit)}` : formatQty(0, fabric.unit)}
            context="Reversals, reductions"
          />
          <StatCard
            label={to ? "Closing" : "In stock now"}
            icon={Package}
            value={formatQty(summary.closing, fabric.unit)}
            tone={to ? "default" : STOCK_TONE[state]}
            context={
              to
                ? `On ${formatDate(to)}`
                : fabric.stockValue != null
                  ? `Worth ${formatMoney(fabric.stockValue)}${reorder}`
                  : reorder.replace(/^ · /, "") || undefined
            }
          />
        </div>
      </section>
    );
  }

  if (!data || !stock) return <StatsSkeleton label="Ledger summary" />;
  return (
    <section aria-label="Ledger summary" aria-busy={refreshing} className={grid}>
      <StatCard label="Movements" icon={ScrollText} value={formatNumber(data.total)} context={period} />
      <StatCard
        label="Received"
        icon={ArrowDownToLine}
        value={perUnit(data.byUnit, "in", "+")}
        context="Purchases, additions"
      />
      <StatCard
        label="Issued / reduced"
        icon={ArrowUpFromLine}
        value={perUnit(data.byUnit, "out", "−")}
        context="Reversals, reductions"
      />
      <StatCard
        label={stock.stockValue != null ? "Stock value" : "Fabrics"}
        icon={Wallet}
        value={stock.stockValue != null ? formatMoney(stock.stockValue) : formatNumber(stock.fabrics)}
        context={
          stock.reorder > 0
            ? `${stock.reorder} fabric${stock.reorder === 1 ? "" : "s"} need reorder`
            : `${stock.fabrics} fabric${stock.fabrics === 1 ? "" : "s"}, none need reorder`
        }
      />
    </section>
  );
}

/**
 * Fabric in store when the season started, brought forward from the season before: the ledger's
 * opening, fabric by fabric. Each opens that fabric's ledger, where the Opening card carries it on.
 */
function BroughtForward({ start, onPick }: { start: string; onPick: (fabricId: string) => void }) {
  const view = useSeason();
  const dayBefore = new Date(Date.parse(`${start}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const previous = view?.seasons
    .filter((season) => season.status === "CLOSED" && season.number < (view.season?.number ?? 0))
    .sort((a, b) => b.number - a.number)[0];
  const list = useFabricList({
    asOf: previous?.endDate ?? dayBefore,
    ...(previous ? { seasonId: previous.id } : {}),
    balanceMin: 0.001,
    sort: "fabric",
    dir: "asc",
    page: 1,
    pageSize: 100,
  });
  const fabrics = list.data?.fabrics ?? [];
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  if (fabrics.length === 0) return null;

  const term = search.trim().toLowerCase();
  const shown = term
    ? fabrics.filter((fabric) => `${fabric.name} ${fabric.code}`.toLowerCase().includes(term))
    : fabrics;
  // Kilograms and metres are never added together.
  const totals = (["KG", "METER"] as const)
    .map((unit) => ({
      unit,
      sum: fabrics.filter((fabric) => fabric.unit === unit).reduce((total, fabric) => total + fabric.balance, 0),
    }))
    .filter((total) => total.sum > 0);
  const from = previous ? ` from ${previous.name}` : "";

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <ArchiveRestore aria-hidden />
        Brought forward
        <span className="rounded-full bg-info-soft px-1.5 text-xs text-info tabular-nums">{fabrics.length}</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="h-[min(36rem,calc(100dvh-2rem))] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Brought forward{from}</DialogTitle>
            <DialogDescription>
              Fabric in store when this season started. Pick one to open its ledger.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-surface-subtle px-3.5 py-2.5">
              <dt className="text-xs text-muted-foreground">Fabrics</dt>
              <dd className="font-semibold tabular-nums">{fabrics.length}</dd>
            </div>
            <div className="rounded-lg bg-surface-subtle px-3.5 py-2.5">
              <dt className="text-xs text-muted-foreground">In store</dt>
              <dd className="font-semibold tabular-nums">
                {totals.map((total) => formatQty(total.sum, total.unit)).join(" · ")}
              </dd>
            </div>
          </dl>
          {fabrics.length > 1 ? (
            <div className="relative">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                aria-label="Search fabrics"
                placeholder="Search fabric or code…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="pl-9"
              />
            </div>
          ) : null}
          <ul className="min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain rounded-lg border">
            {shown.length === 0 ? (
              <li className="px-4 py-6 text-center text-[13px] text-muted-foreground">No fabric matches “{search}”.</li>
            ) : (
              shown.map((fabric) => (
                <li key={fabric.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onPick(fabric.id);
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[13px] transition-colors outline-none hover:bg-muted focus-visible:bg-muted"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{fabric.name}</span>
                      <span className="block font-mono text-xs text-muted-foreground">{fabric.code}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatQty(fabric.balance, fabric.unit)}</span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))
            )}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}

function StatsSkeleton({ label, heading = false }: { label: string; heading?: boolean }) {
  return (
    <div aria-label={label} aria-busy className="grid gap-3">
      {heading ? <Skeleton className="h-5 w-56" /> : null}
      <div className="stat-grid">
        {Array.from({ length: 4 }, (_, index) => (
          <StatCardSkeleton key={index} />
        ))}
      </div>
    </div>
  );
}

const VIEWS = [
  { value: "stock" as const, label: "Stock movements" },
  { value: "wastage" as const, label: "Wastage" },
];

export function FabricLedger() {
  const fabrics = useFabricOptions();
  const seasonStart = useSeason()?.range?.from;
  // `fabric` (the picked fabric's id) is the page's own URL key; links point here with it.
  const table = useDataTableState(COLUMNS, ["fabric", "deleted", "view"]);
  const wastage = table.filters.view === "wastage";
  const { fabric: fabricId, ...columnParams } = table.params;

  // Which ledger is shown is the page's own key, not a filter of the movements.
  delete columnParams.view;
  const params = fabricId ? { ...columnParams, fabricId } : columnParams;
  const detail = useFabric(fabricId);
  // A stale or hand-edited link: the id is malformed (400) or no longer exists (404).
  const notFound =
    detail.error instanceof ApiError && (detail.error.code === "NOT_FOUND" || detail.error.code === "VALIDATION_ERROR");
  const movements = useMovements({ ...params, page: table.page, pageSize: table.pageSize });

  const fabric = detail.data;
  const columns = fabricId ? COLUMNS.filter((column) => column.id !== "fabricName") : COLUMNS;
  const data = movements.data;
  const from = table.filters.dateFrom;
  const to = table.filters.dateTo;
  const period = from || to ? `${from ? formatDate(from) : "Start"} – ${to ? formatDate(to) : "today"}` : "All time";
  const pickedName = fabrics.data?.find((option) => option.id === fabricId)?.name;

  return (
    <FabricPage
      title="Stock & Ledger"
      description="Every stock movement with its running balance. Deleted and edited purchases are left out; With deleted brings them back."
    >
      <div className="grid gap-4">
        <SegmentedControl
          aria-label="Ledger"
          className="justify-self-start"
          value={wastage ? "wastage" : "stock"}
          options={VIEWS}
          onValueChange={(next) => table.setFilters({ view: next === "wastage" ? "wastage" : "" })}
        />
        {wastage ? (
          <WastageRegister />
        ) : notFound ? (
          <div className="rounded-lg border bg-card">
            <EmptyState
              icon={ScrollText}
              title="This fabric could not be found"
              description="It may have been removed, or the link is incomplete."
              action={
                <Button variant="outline" size="sm" onClick={() => table.setFilters({ fabric: "" })}>
                  Show all fabrics
                </Button>
              }
            />
          </div>
        ) : (
          <LedgerStats
            fabricId={fabricId}
            fabric={fabric}
            data={data}
            period={period}
            to={to}
            refreshing={movements.isPlaceholderData}
            failed={movements.isError}
          />
        )}

        {notFound || wastage ? null : (
          <DataTable
            id="fabric-ledger"
            columns={columns}
            rows={data?.movements}
            rowId={(movement) => movement.id}
            total={data?.total}
            state={table}
            isFetching={movements.isFetching}
            isPlaceholderData={movements.isPlaceholderData}
            error={movements.error}
            onRetry={() => void movements.refetch()}
            searchLabel="Search movements"
            searchPlaceholder="Search fabric, reason…"
            isEmpty={Object.keys(columnParams).length === 0}
            empty={{
              icon: ScrollText,
              title: fabric ? `No stock movements for ${fabric.name} yet` : "No stock movements yet",
              description: "Purchases, reversals and adjustments appear here with a running balance.",
            }}
            toolbarStart={
              <>
              <DeletedView state={table} />
              <FabricCombobox
                aria-label="Fabric"
                placeholder="All fabrics"
                fabrics={fabrics.data ?? []}
                value={fabricId ?? ""}
                onChange={(next) => table.setFilters({ fabric: next })}
                clearable
                className="w-full sm:w-64"
              />
              </>
            }
            extraFilters={
              fabricId
                ? [
                    {
                      label: "Fabric",
                      value: pickedName ?? "Selected fabric",
                      onClear: () => table.setFilters({ fabric: "" }),
                    },
                  ]
                : []
            }
            exportPath="/fabrics/movements/export"
            exportParams={params}
            toolbarEnd={
              <>
                {fabricId || !seasonStart || table.filters.dateFrom ? null : (
                  <BroughtForward start={seasonStart} onPick={(next) => table.setFilters({ fabric: next })} />
                )}
              </>
            }
            rowHref={(movement) =>
              movement.inward ? `/fabric/purchases/${movement.inward.id}` : `/fabric/${movement.fabric.id}`
            }
            rowActions={(movement) => (
              <RowMenuItems
                items={[
                  {
                    group: "open",
                    label: movement.inward ? `Open purchase ${inwardNumber(movement.inward.number)}` : "",
                    href: movement.inward ? `/fabric/purchases/${movement.inward.id}` : undefined,
                    hidden: !movement.inward,
                  },
                  {
                    group: "goto",
                    label: `Open ${movement.fabric.name}`,
                    icon: Layers,
                    href: `/fabric/${movement.fabric.id}`,
                  },
                  {
                    group: "workflow",
                    label: `Show only ${movement.fabric.name}`,
                    onSelect: () => table.setFilters({ fabric: movement.fabric.id }),
                    hidden: Boolean(fabricId),
                  },
                ]}
              />
            )}
          />
        )}
      </div>
    </FabricPage>
  );
}
