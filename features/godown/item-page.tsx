"use client";

import {
  Boxes,
  IndianRupee,
  Layers,
  PackageCheck,
  PackagePlus,
  Scissors,
  Truck,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { Page } from "@/components/page-header";
import { StatCard, StatCardSkeleton } from "@/components/stat-card";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusChip, type StatusTone } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";
import { NeedsSeason } from "@/features/seasons/season-gate";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { cn } from "@/lib/utils";

import { AdjustDialog, DispatchDialog, MovementsTable } from "./godown-page";
import { ImportDialog } from "./imports";
import { useFinishedLots, useStockItem, type FinishedLot, type LotStage, type StockItem } from "./godown.api";

const STAGE: Record<LotStage, { label: string; tone: StatusTone }> = {
  production: { label: "In production", tone: "info" },
  packing: { label: "To pack", tone: "warning" },
  done: { label: "Finished", tone: "success" },
};

const n = (value: number) => value.toLocaleString("en-IN");

const LOT_COLUMNS: DataColumn<FinishedLot>[] = [
  {
    id: "date",
    header: "Date",
    sortable: true,
    filter: { type: "date" },
    season: true,
    skeleton: { width: "w-20" },
    cell: (row) => <span className="whitespace-nowrap">{formatDate(row.productionDate)}</span>,
  },
  {
    id: "lot",
    header: "Lot",
    sortable: true,
    hideable: false,
    filter: { type: "text", placeholder: "Lot contains…" },
    skeleton: { width: "w-20" },
    cell: (row) => <span className="font-mono font-medium">{row.lotNumber}</span>,
  },
  {
    id: "cut",
    header: "Cut",
    align: "right",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-10" },
    cell: (row) => <span className="tabular-nums">{n(row.cut)}</span>,
  },
  {
    id: "good",
    header: "Good",
    align: "right",
    sortable: true,
    filter: { type: "number" },
    skeleton: { sub: true, width: "w-10" },
    cell: (row) => (
      <>
        <p className="tabular-nums">{n(row.good)}</p>
        {row.reject || row.rework ? (
          <p className="text-xs text-muted-foreground">
            {row.reject ? `${row.reject} rejected` : ""}
            {row.reject && row.rework ? " · " : ""}
            {row.rework ? `${row.rework} in rework` : ""}
          </p>
        ) : null}
      </>
    ),
  },
  {
    id: "packed",
    header: "Packed",
    align: "right",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-10" },
    cell: (row) => <span className="font-semibold tabular-nums">{n(row.packed)}</span>,
  },
  {
    id: "toPack",
    header: "To pack",
    align: "right",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-10" },
    cell: (row) => (
      <span className={row.toPack > 0 ? "font-medium text-warning tabular-nums" : "text-muted-foreground tabular-nums"}>
        {n(row.toPack)}
      </span>
    ),
  },
  {
    id: "stage",
    header: "Stage",
    filter: {
      type: "enum",
      // SAFETY: STAGE is keyed by exactly the LotStage values.
      options: (Object.keys(STAGE) as LotStage[]).map((value) => ({
        value,
        label: STAGE[value].label,
      })),
    },
    skeleton: { sub: true, width: "w-20" },
    cell: (row) => (
      <>
        <StatusChip tone={STAGE[row.stage].tone}>{STAGE[row.stage].label}</StatusChip>
        {row.stage === "production" ? (
          <p className="mt-0.5 text-xs text-muted-foreground">
            {[row.unissued ? `${row.unissued} to issue` : "", row.wip ? `${row.wip} with teams` : ""]
              .filter(Boolean)
              .join(" · ")}
          </p>
        ) : row.lastPacked ? (
          <p className="mt-0.5 text-xs text-muted-foreground">Last packed {formatDate(row.lastPacked)}</p>
        ) : null}
      </>
    ),
  },
];

function LotTable({ articleId }: { articleId: string }) {
  const table = useDataTableState(LOT_COLUMNS);
  const params = { ...table.params, articleId };
  const lots = useFinishedLots({ ...params, page: table.page, pageSize: table.pageSize });

  return (
    <DataTable
      id="item-lots"
      columns={LOT_COLUMNS}
      rows={lots.data?.lots}
      rowId={(row) => row.id}
      total={lots.data?.total}
      state={table}
      isFetching={lots.isFetching}
      isPlaceholderData={lots.isPlaceholderData}
      error={lots.error}
      onRetry={() => void lots.refetch()}
      searchLabel="Search lots"
      searchPlaceholder="Search lot…"
      isEmpty={Object.keys(table.params).length === 0}
      empty={{
        icon: Boxes,
        title: "No lots of this item",
        description: "Lots appear here once their cutting is finalized, through stitching and packing.",
      }}
      exportPath="/godown/finished-goods/export"
      exportParams={params}
    />
  );
}

/** Each size of the item: pieces packed in, gone out and in the godown now. */
function SizeGrid({ item }: { item: StockItem }) {
  if (item.sizes.length === 0) {
    return (
      <p className="rounded-lg border border-dashed px-4 py-6 text-center text-[13px] text-muted-foreground">
        Nothing packed yet. Sizes appear here once pieces reach the godown.
      </p>
    );
  }

  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8" aria-label="Stock by size">
      {item.sizes.map((size) => (
        <li
          key={size.size}
          className={cn("grid gap-1 rounded-lg border bg-card p-3", size.balance === 0 && "opacity-60")}
        >
          <span className="text-xs font-medium text-muted-foreground">Size {size.size}</span>
          <span className="text-xl font-semibold tabular-nums">{n(size.balance)}</span>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {n(size.in)} in · {n(size.out)} out
          </span>
          {size.avgCost !== null && size.balance > 0 ? (
            <span className="text-[11px] tabular-nums" title="Cost per piece × pieces in stock">
              {moneyText(size.avgCost)}/pc · <span className="font-medium">{moneyText(size.value)}</span>
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

const TABS = ["lots", "movements"] as const;

/** One item (design), every lot of it together: where its pieces are, by size and by lot. */
export function GodownItemPage() {
  const { articleId } = useParams<{ articleId: string }>();
  const { data: user } = useCurrentUser();
  const item = useStockItem(articleId);
  const { filters, setFilters } = useUrlFilters(["view"]);
  const tab = (TABS as readonly string[]).includes(filters.view ?? "") ? filters.view! : "lots";
  const [dialog, setDialog] = useState<{ kind: "dispatch" | "adjust" | "import"; key: number } | null>(null);
  const canManage = hasPermission(user, "godown.manage");
  const canImport = hasPermission(user, "godown.import");
  const data = item.data;
  const close = (open: boolean) => (open ? undefined : setDialog(null));

  return (
    <RequirePermission permission="godown.view" title="Godown">
      <Page
        title={data?.article.name ?? (item.isLoading ? "Item" : "Item not found")}
        back={{ href: "/godown", label: "Back to the godown" }}
        description={
          data ? (
            <>
              {data.article.code} · {n(data.lots)} {data.lots === 1 ? "lot" : "lots"} · all colours and lots together
            </>
          ) : undefined
        }
        actions={
          <NeedsSeason>
            {canImport && data ? (
              <Button variant="outline" onClick={() => setDialog({ kind: "import", key: Date.now() })}>
                <PackagePlus aria-hidden />
                Buy more
              </Button>
            ) : null}
            {canManage && data ? (
              <>
                <Button variant="outline" onClick={() => setDialog({ kind: "adjust", key: Date.now() })}>
                  Correct a count
                </Button>
                <Button disabled={data.balance === 0} onClick={() => setDialog({ kind: "dispatch", key: Date.now() })}>
                  <Truck aria-hidden />
                  Dispatch
                </Button>
              </>
            ) : null}
          </NeedsSeason>
        }
      >
        {item.isError ? (
          <ErrorState title="Could not load the item" error={item.error} onRetry={() => void item.refetch()} />
        ) : item.isLoading ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {Array.from({ length: 5 }, (_, index) => (
              <StatCardSkeleton key={index} />
            ))}
          </div>
        ) : !data ? (
          <div className="rounded-lg border bg-card">
            <EmptyState
              icon={Warehouse}
              title="This item has no lots or stock"
              description="It may have been merged into another item."
              action={
                <Button variant="outline" size="sm" render={<Link href="/godown" />} nativeButton={false}>
                  Back to the godown
                </Button>
              }
            />
          </div>
        ) : (
          <div className="grid gap-5">
            <div className={cn("grid grid-cols-2 gap-3", data.value !== null ? "lg:grid-cols-6" : "lg:grid-cols-5")}>
              <StatCard
                label="In godown"
                icon={Warehouse}
                value={n(data.balance)}
                context={
                  data.imported > 0
                    ? `${n(data.packed)} made · ${n(data.imported)} bought in`
                    : `${data.sizes.filter((size) => size.balance > 0).length} sizes in stock`
                }
                tone="success"
              />
              <StatCard
                label="In production"
                icon={Scissors}
                value={n(data.inProduction)}
                context="Cut, with teams or in rework"
                href={`/stitching?q=${encodeURIComponent(data.article.name)}`}
              />
              <StatCard
                label="To pack"
                icon={PackageCheck}
                value={n(data.toPack)}
                context={`${n(data.good)} Good so far`}
                tone={data.toPack > 0 ? "warning" : "default"}
                href="/packing"
              />
              <StatCard label="Packed" icon={Layers} value={n(data.packed)} context={`${n(data.cut)} cut in all`} />
              <StatCard
                label="Dispatched"
                icon={Truck}
                value={n(data.dispatched)}
                context={data.reject ? `${n(data.reject)} rejected` : undefined}
                href="/godown?tab=dispatches"
              />
              {data.value !== null ? (
                <StatCard
                  label="Stock value"
                  icon={IndianRupee}
                  value={moneyText(data.value)}
                  context={
                    data.unvalued > 0
                      ? `${n(data.unvalued)} pcs have no cost yet`
                      : data.provisional
                        ? "At cost · provisional (a lot is open)"
                        : "At cost"
                  }
                  tone={data.unvalued > 0 ? "warning" : "default"}
                />
              ) : null}
            </div>

            <section className="grid gap-3" aria-labelledby="item-sizes">
              <h2 id="item-sizes" className="text-sm font-semibold">
                Stock by size
              </h2>
              <SizeGrid item={data} />
            </section>

            <Tabs value={tab} onValueChange={(value) => setFilters({ view: value === "lots" ? "" : String(value) })}>
              <TabsList>
                <TabsTrigger value="lots">Lots · {n(data.lots)}</TabsTrigger>
                <TabsTrigger value="movements">In &amp; out</TabsTrigger>
              </TabsList>
            </Tabs>
            {tab === "lots" ? <LotTable articleId={articleId} /> : <MovementsTable articleId={articleId} />}
          </div>
        )}

        {dialog?.kind === "dispatch" ? (
          <DispatchDialog key={dialog.key} articleId={articleId} onOpenChange={close} />
        ) : null}
        {dialog?.kind === "adjust" ? (
          <AdjustDialog key={dialog.key} articleId={articleId} onOpenChange={close} />
        ) : null}
        {dialog?.kind === "import" && data ? (
          <ImportDialog
            key={dialog.key}
            item={data.article.name}
            onOpenChange={close}
            onDone={() => setFilters({ view: "movements" })}
          />
        ) : null}
      </Page>
    </RequirePermission>
  );
}
