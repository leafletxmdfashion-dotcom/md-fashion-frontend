"use client";

import { Calculator, Layers, Pencil, Plus, Recycle, Scissors, Shirt, Timer } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { StatCard, StatCardSkeleton, StatGrid } from "@/components/stat-card";
import { StatusChip } from "@/components/status-chip";
import { RowMenuItems } from "@/components/row-menu";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate } from "@/features/fabric/lib/format";
import { CarriedChip } from "@/features/seasons/carried-chip";
import { NeedsSeason } from "@/features/seasons/season-gate";

import { useBatches, useLots } from "../hooks/use-production";
import { BATCH_STATUS, bothUnits, cutNumber, kgText } from "../lib/format";
import type { BatchListItem, BatchStatus } from "../types/production.types";
import { ButtonLink } from "./form-parts";
import { ProductionPage } from "./production-pages";
import { WastageCuttingDialog } from "./wastage-cutting-dialog";

// SAFETY: the label map is a total Record over the union, so its keys are exactly the union members.
const BATCH_STATUS_OPTIONS = (Object.keys(BATCH_STATUS) as BatchStatus[]).map((value) => ({
  value,
  label: BATCH_STATUS[value].label,
}));

const BATCH_COLUMNS: DataColumn<BatchListItem>[] = [
  {
    id: "date",
    header: "Date",
    className: "hidden sm:table-cell",
    sortable: true,
    filter: { type: "date" },
    season: true,
    carried: true,
    skeleton: { width: "w-20" },
    cell: (batch) => (
      <>
        <span className="block whitespace-nowrap text-muted-foreground">{formatDate(batch.cuttingDate)}</span>
        <CarriedChip date={batch.cuttingDate} />
      </>
    ),
  },
  {
    id: "number",
    header: "Cutting no.",
    sortable: true,
    hideable: false,
    filter: { type: "number" },
    skeleton: { sub: true, width: "w-20" },
    cell: (batch) => (
      <>
        <Link
          href={`/cutting/${batch.id}`}
          onClick={(event) => event.stopPropagation()}
          className="font-mono text-[13px] font-medium text-foreground hover:underline"
        >
          {cutNumber(batch.number)}
        </Link>
        <p className="text-xs text-muted-foreground sm:hidden">{formatDate(batch.cuttingDate)}</p>
      </>
    ),
  },
  {
    id: "lot",
    header: "Lot",
    sortable: true,
    filter: { type: "text", placeholder: "Lot or item contains…" },
    skeleton: { sub: true, width: "w-28" },
    cell: (batch) => (
      <>
        <p className="font-mono text-[13px] font-medium">{batch.lot.lotNumber}</p>
        <p className="text-xs text-muted-foreground">
          {batch.lot.articleName} · {batch.lot.fabricName}
        </p>
      </>
    ),
  },
  {
    id: "master",
    header: "Cutting master",
    className: "hidden lg:table-cell",
    sortable: true,
    filter: { type: "text", placeholder: "Name contains…" },
    skeleton: { width: "w-24" },
    cell: (batch) => <span className="text-muted-foreground">{batch.cuttingMaster ?? "—"}</span>,
  },
  {
    id: "issued",
    header: "Issued",
    align: "right",
    className: "hidden md:table-cell",
    sortable: true,
    filter: { type: "number", unit: "kg" },
    skeleton: { width: "w-16" },
    cell: (batch) => <span className="tabular-nums">{kgText(batch.issuedKg, batch.lot.unit)}</span>,
  },
  {
    id: "pala",
    header: "Pala",
    align: "right",
    className: "hidden sm:table-cell",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-10" },
    cell: (batch) => <span className="tabular-nums">{batch.pala ?? "—"}</span>,
  },
  {
    id: "pieces",
    header: "Pieces",
    align: "right",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-10" },
    cell: (batch) => <span className="font-medium tabular-nums">{batch.acceptedPieces ?? "—"}</span>,
  },
  {
    id: "wastage",
    header: "Wastage",
    align: "right",
    className: "hidden md:table-cell",
    sortable: true,
    filter: { type: "number", unit: "kg" },
    skeleton: { width: "w-16" },
    cell: (batch) => (
      <span className="tabular-nums text-muted-foreground">{kgText(batch.wastageKg, batch.lot.unit)}</span>
    ),
  },
  {
    id: "status",
    header: "Status",
    sortable: true,
    filter: { type: "enum", options: BATCH_STATUS_OPTIONS },
    skeleton: { width: "w-20" },
    cell: (batch) => <StatusChip tone={BATCH_STATUS[batch.status].tone}>{BATCH_STATUS[batch.status].label}</StatusChip>,
  },
];

// The questions people open this page with, one tap each. Deleted cuttings are a list of their own.
const CUTTING_VIEWS = [
  { value: "current", label: "Current", status: "" },
  { value: "open", label: "Open", status: "DRAFT,ISSUED" },
  { value: "finalized", label: "Finalized", status: "FINALIZED" },
  { value: "deleted", label: "Deleted", status: "" },
];

export function NewCuttingButton() {
  const { data: user } = useCurrentUser();

  return hasPermission(user, "production.manage") ? (
    <NeedsSeason>
      <ButtonLink href="/cutting/new">
        <Plus aria-hidden />
        New cutting
      </ButtonLink>
    </NeedsSeason>
  ) : null;
}

/** Pieces cut from leftover fabric: a lot of its own, no fabric taken from the store. */
function CutFromWastageButton() {
  const { data: user } = useCurrentUser();
  const [open, setOpen] = useState(false);

  if (!hasPermission(user, "production.manage") || !hasPermission(user, "cutting.finalize")) return null;

  return (
    <>
      <NeedsSeason>
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          <Recycle aria-hidden />
          Cut from wastage
        </Button>
      </NeedsSeason>
      {open ? <WastageCuttingDialog onOpenChange={setOpen} /> : null}
    </>
  );
}

function Stats() {
  const lots = useLots({ page: 1, pageSize: 1 });
  const summary = lots.data?.summary;

  if (lots.isError) return null;

  if (!summary) {
    return (
      <StatGrid aria-hidden>
        {Array.from({ length: 4 }, (_, index) => (
          <StatCardSkeleton key={index} />
        ))}
      </StatGrid>
    );
  }

  const holding = `${summary.inCuttingKg}${summary.inCuttingM}`.replace(/[0.]/g, "") !== "";

  return (
    <StatGrid>
      <StatCard
        label="Open cutting"
        icon={Scissors}
        value={String(summary.openBatches)}
        context="Drafts and fabric issued"
        href="/cutting?status=DRAFT,ISSUED"
      />
      <StatCard
        label="Pieces cut this month"
        icon={Shirt}
        value={summary.piecesThisMonth.toLocaleString("en-IN")}
        context="From finalized cutting"
        href="/cutting?status=FINALIZED"
      />
      <StatCard
        label="Fabric used this month"
        icon={Layers}
        value={bothUnits(summary.consumedKgThisMonth, summary.consumedMThisMonth)}
        context={`${bothUnits(summary.wastageKgThisMonth, summary.wastageMThisMonth)} wastage`}
      />
      <StatCard
        label="Fabric in cutting"
        icon={Timer}
        value={bothUnits(summary.inCuttingKg, summary.inCuttingM)}
        context="Issued, not yet finalized"
        tone={holding ? "warning" : "default"}
        href="/cutting?status=ISSUED"
      />
    </StatGrid>
  );
}

/** The Cutting page: figures, then every cutting with its lot. */
export function CuttingHome() {
  const router = useRouter();
  const { data: user } = useCurrentUser();
  const canCost = hasPermission(user, "costing.view");
  const table = useDataTableState(BATCH_COLUMNS);
  // /cutting?deleted=true: the Deleted view. The working list leaves deleted cuttings out.
  const pathname = usePathname();
  const search = useSearchParams();
  const deleted = search.get("deleted") === "true";
  const canEdit =
    hasPermission(user, "production.manage") &&
    (hasPermission(user, "cutting.reverse") || hasPermission(user, "corrections.self"));
  const list = useBatches({
    ...table.params,
    page: table.page,
    pageSize: table.pageSize,
    deleted: deleted ? "true" : undefined,
  });
  const status = table.filters.status ?? "";
  const view = deleted ? "deleted" : (CUTTING_VIEWS.find((item) => item.status && item.status === status)?.value ?? "current");
  const showView = (value: string) => {
    const next = new URLSearchParams(search);
    const picked = CUTTING_VIEWS.find((item) => item.value === value);

    if (value === "deleted") next.set("deleted", "true");
    else next.delete("deleted");

    if (picked?.status) next.set("status", picked.status);
    else next.delete("status");

    next.delete("page");
    router.replace(`${pathname}?${next.toString()}`);
  };
  const data = list.data;

  return (
    <ProductionPage
      title="Cutting"
      description="Every cutting with its lot, from draft to finalized pieces."
      actions={
        <>
          <CutFromWastageButton />
          <NewCuttingButton />
        </>
      }
    >
      <div className="grid gap-4">
        <Stats />
        <DataTable
          toolbarStart={
            <SegmentedControl
              aria-label="Which cuttings to show"
              value={view}
              onValueChange={showView}
              options={CUTTING_VIEWS}
            />
          }
          id="cutting-batches"
          exportPath="/cutting-batches/export"
          columns={BATCH_COLUMNS}
          rows={data?.batches}
          rowId={(batch) => batch.id}
          total={data?.total}
          state={table}
          isFetching={list.isFetching}
          isPlaceholderData={list.isPlaceholderData}
          error={list.error}
          onRetry={() => void list.refetch()}
          searchLabel="Search cutting"
          searchPlaceholder="Search cutting no., lot, item or master…"
          isEmpty={data !== undefined && data.total === 0 && !table.isFiltered && !deleted}
          empty={{
            icon: Scissors,
            title: "No cutting yet",
            description: "Start with New cutting: type the lot number, the item and fabric, then the Thaan you cut.",
            action: <NewCuttingButton />,
          }}
          onRowClick={(batch) => router.push(`/cutting/${batch.id}`)}
          rowActions={(batch) => (
            <RowMenuItems
              items={[
                { group: "open", label: `Open cutting ${cutNumber(batch.number)}`, href: `/cutting/${batch.id}` },
                {
                  group: "open",
                  label: `Edit ${cutNumber(batch.number)}`,
                  icon: Pencil,
                  // An open cutting is its own form; a finalized one opens in edit mode.
                  href: batch.status === "FINALIZED" ? `/cutting/${batch.id}?edit=1` : `/cutting/${batch.id}`,
                  hidden: !canEdit || deleted,
                },
                {
                  group: "goto",
                  label: `Pieces of ${batch.lot.lotNumber} in stitching`,
                  icon: Shirt,
                  href: `/stitching?lotId=${batch.lot.id}`,
                },
                {
                  group: "goto",
                  label: `Cost sheet of ${batch.lot.lotNumber}`,
                  icon: Calculator,
                  href: `/costing/${batch.lot.id}`,
                  hidden: !canCost,
                },
              ]}
            />
          )}
        />
      </div>
    </ProductionPage>
  );
}
