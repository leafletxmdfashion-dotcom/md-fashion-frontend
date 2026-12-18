"use client";

import { Layers, PackagePlus, Plus, ReceiptText, Wallet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { DeleteDialog } from "@/components/corrections/delete-dialog";
import { RowMenuItems } from "@/components/row-menu";

import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { StatCard, StatCardSkeleton, StatGrid } from "@/components/stat-card";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { canCorrect, hasPermission } from "@/features/auth/lib/permissions";
import { cn } from "@/lib/utils";
import { CarriedChip } from "@/features/seasons/carried-chip";
import { NeedsSeason } from "@/features/seasons/season-gate";

import { useDeleteInward, useFabricOptions, useInwards } from "../hooks/use-fabric";
import { formatDate, formatMoney, formatQty, inwardNumber, UNIT_LABEL } from "../lib/format";
import type { FabricUnit, Inward } from "../types/fabric.types";
import { AddBillDialog } from "./add-bill-dialog";
import { EditInwardDialog } from "./edit-inward-dialog";
import { FabricCombobox } from "./fabric-combobox";
import { FabricPage } from "./fabric-page";
import { InwardFormDialog } from "./inward-form-dialog";

const COLUMNS: DataColumn<Inward>[] = [
  {
    id: "date",
    header: "Date",
    className: "hidden sm:table-cell",
    sortable: true,
    filter: { type: "date" },
    season: true,
    carried: true,
    skeleton: { width: "w-20" },
    cell: (inward) => (
      <>
        <span className="block whitespace-nowrap text-muted-foreground">{formatDate(inward.inwardDate)}</span>
        <CarriedChip date={inward.inwardDate} />
      </>
    ),
  },
  {
    id: "number",
    header: "No.",
    className: "hidden sm:table-cell",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-14" },
    cell: (inward) => <span className="font-mono text-xs">{inwardNumber(inward.number)}</span>,
  },
  {
    id: "fabric",
    header: "Fabric",
    sortable: true,
    hideable: false,
    filter: { type: "text", placeholder: "Name or code contains…" },
    skeleton: { sub: true, width: "w-28" },
    cell: (inward) => (
      <>
        <p className="font-medium">{inward.fabric.name}</p>
        <p className="text-xs text-muted-foreground md:hidden">
          <span className="sm:hidden">{formatDate(inward.inwardDate)} · </span>
          {formatQty(inward.quantity, inward.fabric.unit)}
        </p>
      </>
    ),
  },
  {
    id: "quantity",
    header: "Quantity",
    align: "right",
    className: "hidden md:table-cell",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-16" },
    cell: (inward) => formatQty(inward.quantity, inward.fabric.unit),
  },
  {
    id: "rate",
    header: "Rate",
    align: "right",
    className: "hidden lg:table-cell",
    sortable: true,
    filter: { type: "number", unit: "Rs" },
    skeleton: { width: "w-14" },
    cell: (inward) => (
      <span className="whitespace-nowrap text-muted-foreground">
        {inward.rate != null ? (
          `${formatMoney(inward.rate)}/${UNIT_LABEL[inward.fabric.unit]}`
        ) : inward.billStatus === "PENDING" ? (
          <span className="text-warning">Bill pending</span>
        ) : (
          "—"
        )}
      </span>
    ),
  },
  {
    id: "amount",
    header: "Amount",
    align: "right",
    sortable: true,
    filter: { type: "number", unit: "Rs" },
    skeleton: { width: "w-24" },
    cell: (inward) => (
      <span className={cn("font-medium whitespace-nowrap", inward.reversal && "text-muted-foreground line-through")}>
        {inward.amount != null ? formatMoney(inward.amount) : "—"}
      </span>
    ),
  },
  {
    id: "supplier",
    header: "Supplier / invoice",
    className: "hidden xl:table-cell",
    sortable: true,
    filter: { type: "text", placeholder: "Supplier or invoice contains…" },
    skeleton: { sub: true, width: "w-28" },
    cell: (inward) => (
      <>
        <p className="max-w-48 truncate">{inward.supplier ?? "—"}</p>
        <p className="text-xs text-muted-foreground">{inward.invoiceRef ?? ""}</p>
      </>
    ),
  },
  {
    id: "status",
    header: "Status",
    sortable: true,
    skeleton: { width: "w-14" },
    cell: (inward) =>
      inward.reversal ? (
        <StatusChip tone="danger">Deleted</StatusChip>
      ) : inward.billStatus === "PENDING" ? (
        <StatusChip tone="warning">Bill pending</StatusChip>
      ) : (
        <StatusChip tone="success">Posted</StatusChip>
      ),
  },
];

// "Export selected" writes the same columns as the server export, so one spreadsheet template fits both.
// Rate and amount come back null without costing.view, so those columns (and their filters) are dropped.
const COLUMNS_WITHOUT_COST = COLUMNS.filter((column) => column.id !== "rate" && column.id !== "amount");

export function InwardList() {
  const { data: user } = useCurrentUser();
  const table = useDataTableState(COLUMNS, ["fabricId", "billStatus", "deleted"]);
  const inwards = useInwards({ ...table.params, page: table.page, pageSize: table.pageSize });
  const fabrics = useFabricOptions();
  // `key` remounts the dialog so each open starts fresh.
  const remove = useDeleteInward();
  const [dialog, setDialog] = useState<{
    kind: "purchase" | "edit" | "delete" | "bill";
    inward?: Inward;
    key: number | string;
  } | null>(null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  const canPost = hasPermission(user, "fabric.inward");
  const canSeeCost = hasPermission(user, "costing.view");
  // The bill is a price: adding it needs See prices & costs as well as Add purchases.
  const canBill = canPost && canSeeCost;
  const waitingOnly = table.filters.billStatus === "PENDING";
  const showDeleted = table.filters.deleted === "1";
  // Keyed by row: each open of a row's dialog starts fresh.
  const open = (kind: "edit" | "delete" | "bill", inward: Inward) =>
    setDialog({ kind, inward, key: `${kind}:${inward.id}` });
  const data = inwards.data;
  const quantities = Object.entries(data?.totalQuantity ?? {}) as [FabricUnit, number][];
  const pickedFabric = fabrics.data?.find((fabric) => fabric.id === table.filters.fabricId);
  const anyFilter = Object.keys(table.params).length > 0;

  return (
    <FabricPage
      title="Purchase / Inward"
      description="Fabric received from suppliers. Adding a purchase creates the fabric if it is new and adds it to stock through the ledger."
      actions={
        <NeedsSeason>
        {canPost ? (
          <Button onClick={() => setDialog({ kind: "purchase", key: Date.now() })}>
            <Plus aria-hidden />
            Add purchase
          </Button>
        ) : null}
        </NeedsSeason>
      }
    >
      <div className="grid gap-4">
        {/* Totals follow the search and filters; reversed purchases do not count. */}
        {!data ? (
          inwards.isError ? null : (
            <StatGrid aria-hidden>
              {Array.from({ length: canSeeCost ? 4 : 2 }, (_, index) => (
                <StatCardSkeleton key={index} />
              ))}
            </StatGrid>
          )
        ) : (
          <StatGrid role="region" aria-label="Purchase totals">
            <StatCard
              label="Purchases"
              icon={PackagePlus}
              value={data.total.toLocaleString("en-IN")}
              context={anyFilter ? "matching the filters" : "all time"}
            />
            <StatCard
              label="Quantity received"
              icon={Layers}
              value={quantities.length > 0 ? quantities.map(([unit, qty]) => formatQty(qty, unit)).join(" · ") : "—"}
              context="posted purchases"
            />
            {data.totalAmount != null ? (
              <StatCard
                label="Purchase value"
                icon={Wallet}
                value={formatMoney(data.totalAmount)}
                context="posted purchases"
              />
            ) : null}
            {canSeeCost ? (
              <StatCard
                label="Waiting for bill"
                icon={ReceiptText}
                value={data.billsPending.toLocaleString("en-IN")}
                tone={data.billsPending > 0 ? "warning" : "default"}
                context={data.billsPending === 1 ? "purchase without a rate yet" : "purchases without a rate yet"}
                onClick={() => table.setFilters({ billStatus: "PENDING", deleted: "" })}
              />
            ) : null}
          </StatGrid>
        )}
        <DataTable
          id="fabric-purchases"
          columns={canSeeCost ? COLUMNS : COLUMNS_WITHOUT_COST}
          rows={data?.inwards}
          rowId={(inward) => inward.id}
          total={data?.total}
          state={table}
          isFetching={inwards.isFetching}
          isPlaceholderData={inwards.isPlaceholderData}
          error={inwards.error}
          onRetry={() => void inwards.refetch()}
          searchLabel="Search purchases"
          searchPlaceholder="Search fabric, supplier, invoice, FI-no…"
          isEmpty={!anyFilter}
          empty={{
            icon: PackagePlus,
            title: "No purchases yet",
            description: canPost
              ? "Add a purchase to bring fabric into stock. Type the fabric name; new fabrics are created for you."
              : "Posted purchases appear here.",
          }}
          toolbarStart={
            <>
            <SegmentedControl
              aria-label="Show"
              value={showDeleted ? "deleted" : waitingOnly ? "waiting" : "all"}
              options={[
                { value: "all", label: "Posted" },
                ...(canSeeCost ? [{ value: "waiting", label: "Waiting for bill" }] : []),
                { value: "deleted", label: "With deleted" },
              ]}
              onValueChange={(next) =>
                table.setFilters({
                  billStatus: next === "waiting" ? "PENDING" : "",
                  deleted: next === "deleted" ? "1" : "",
                })
              }
            />
            <FabricCombobox
              aria-label="Filter by fabric"
              placeholder="All fabrics"
              fabrics={fabrics.data ?? []}
              value={table.filters.fabricId ?? ""}
              onChange={(fabricId) => table.setFilters({ fabricId })}
              clearable
              className="w-full sm:w-56"
            />
            </>
          }
          extraFilters={[
            ...(table.filters.fabricId
              ? [
                  {
                    label: "Fabric",
                    value: pickedFabric?.name ?? "Selected fabric",
                    onClear: () => table.setFilters({ fabricId: "" }),
                  },
                ]
              : []),
            ...(waitingOnly
              ? [{ label: "Bill", value: "Waiting for bill", onClear: () => table.setFilters({ billStatus: "" }) }]
              : []),
          ]}
          exportPath="/fabrics/inwards/export"
          rowHref={(inward) => `/fabric/purchases/${inward.id}`}
          rowActions={(inward) => {
            const editable = !inward.reversal && canCorrect(user, "fabric.reverse", inward);

            return (
              <RowMenuItems
                items={[
                  { group: "open", label: "Open purchase", href: `/fabric/purchases/${inward.id}` },
                  {
                    group: "goto",
                    label: `Open ${inward.fabric.name}`,
                    icon: Layers,
                    href: `/fabric/${inward.fabric.id}`,
                  },
                  {
                    group: "workflow",
                    label: "Add bill",
                    icon: ReceiptText,
                    onSelect: () => open("bill", inward),
                    hidden: !(canBill && inward.billStatus === "PENDING" && !inward.reversal),
                  },
                  { group: "edit", label: "Edit", onSelect: () => open("edit", inward), hidden: !editable },
                  { group: "delete", label: "Delete", onSelect: () => open("delete", inward), hidden: !editable },
                ]}
              />
            );
          }}
        />
      </div>

      {dialog?.kind === "purchase" ? (
        <InwardFormDialog key={dialog.key} open onOpenChange={close} defaultFabricName={pickedFabric?.name} />
      ) : null}
      {dialog?.kind === "bill" && dialog.inward ? (
        <AddBillDialog key={dialog.key} inward={dialog.inward} onOpenChange={close} />
      ) : null}
      {dialog?.kind === "edit" && dialog.inward ? (
        <EditInwardDialog key={dialog.key} inward={dialog.inward} showPrice={canSeeCost} onOpenChange={close} />
      ) : null}
      {dialog?.kind === "delete" && dialog.inward ? (
        <DeleteDialog
          key={dialog.key}
          kind="inward"
          id={dialog.inward.id}
          title={`Delete purchase ${inwardNumber(dialog.inward.number)}?`}
          confirmLabel="Delete purchase"
          onOpenChange={close}
          onDelete={async (reason, season) => {
            const number = inwardNumber(dialog.inward!.number);
            await remove.mutateAsync({ id: dialog.inward!.id, reason, ...season });
            toast.success(`${number} deleted.`);
            setDialog(null);
          }}
          onUndone={(count) => toast.success(`${count} entries undone.`)}
        />
      ) : null}
    </FabricPage>
  );
}
