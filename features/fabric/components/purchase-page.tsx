"use client";

import { ArrowUpRight, FileText, History, Layers, NotebookPen, Pencil, ReceiptText, Store, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { DeleteDialog } from "@/components/corrections/delete-dialog";
import { ActivityPanel, DetailBanner, DetailPage, DetailState } from "@/components/detail/detail-page";
import { PANEL_PAGE_SIZES, PanelTable, panelPaging } from "@/components/detail/panel-table";
import { DetailList, DetailRow, InfoCard, InfoCards } from "@/components/detail-list";
import { ActionMenu } from "@/components/row-menu";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { canCorrect, hasPermission } from "@/features/auth/lib/permissions";
import { Panel, Pill } from "@/features/seasons/season-ui";
import { formatDateTime } from "@/lib/dates";

import { useDeleteInward, useInward, useMovements } from "../hooks/use-fabric";
import { formatDate, formatMoney, formatQty, inwardNumber, MOVEMENT_LABEL, UNIT_LABEL } from "../lib/format";
import type { Inward } from "../types/fabric.types";
import { AddBillDialog } from "./add-bill-dialog";
import { EditInwardDialog } from "./edit-inward-dialog";

const BACK = { href: "/fabric/purchases", label: "Purchases" };

function statusOf(inward: Inward) {
  if (inward.replacedById) return <Pill>Older version</Pill>;
  if (inward.reversal) return <Pill tone="danger">Deleted</Pill>;

  return (
    <>
      {inward.billStatus === "PENDING" ? <Pill tone="warning">Bill pending</Pill> : <Pill tone="success">Billed</Pill>}
      {inward.revision > 0 ? <Pill tone="info">Edited</Pill> : null}
    </>
  );
}

/** One purchase: what came in, its bill, who entered and changed it; Edit, Delete and Add bill. */
export function PurchasePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: user } = useCurrentUser();
  const query = useInward(id);
  const remove = useDeleteInward();
  const [dialog, setDialog] = useState<"edit" | "delete" | "bill" | null>(null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  if (!query.data) {
    return (
      <DetailState
        title="Purchase"
        back={BACK}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const inward = query.data;
  const number = inwardNumber(inward.number);
  const unit = UNIT_LABEL[inward.fabric.unit];
  const showPrice = hasPermission(user, "costing.view");
  const live = !inward.reversal;
  const editable = live && canCorrect(user, "fabric.reverse", inward);
  const canBill = live && inward.billStatus === "PENDING" && showPrice && hasPermission(user, "fabric.inward");

  return (
    <DetailPage
      title={`Purchase ${number}`}
      status={statusOf(inward)}
      subtitle={`${inward.fabric.name} · ${formatDate(inward.inwardDate)}`}
      back={BACK}
      actions={
        <>
          {canBill ? (
            <Button onClick={() => setDialog("bill")}>
              <ReceiptText aria-hidden />
              Add bill
            </Button>
          ) : null}
          {editable ? (
            <Button variant="outline" onClick={() => setDialog("edit")}>
              <Pencil aria-hidden />
              Edit
            </Button>
          ) : null}
          <ActionMenu
            label={`More actions for ${number}`}
            items={[
              {
                group: "goto",
                label: `Open ${inward.fabric.name}`,
                icon: Layers,
                href: `/fabric/${inward.fabric.id}`,
              },
              {
                group: "goto",
                label: "Open in stock ledger",
                icon: History,
                href: `/fabric/ledger?fabric=${inward.fabric.id}`,
              },
              {
                group: "delete",
                label: "Delete",
                icon: Trash2,
                onSelect: () => setDialog("delete"),
                hidden: !editable,
              },
            ]}
          />
        </>
      }
      banner={
        inward.replacedById ? (
          <DetailBanner
            icon={History}
            title="This is an older version of the purchase"
            action={{
              href: `/fabric/purchases/${inward.replacedById}`,
              label: "Open current version",
            }}
          >
            It was edited on {formatDateTime(inward.reversal!.at)}
            {inward.reversal!.by ? ` by ${inward.reversal!.by}` : ""}. It no longer counts in stock or costs.
          </DetailBanner>
        ) : inward.reversal ? (
          <DetailBanner tone="danger" icon={Trash2} title="This purchase was deleted">
            {formatDateTime(inward.reversal.at)}
            {inward.reversal.by ? ` by ${inward.reversal.by}` : ""}
            {inward.reversal.reason ? ` · ${inward.reversal.reason}` : ""}. Its fabric was taken back out of stock.
          </DetailBanner>
        ) : null
      }
      metrics={[
        {
          label: "Quantity",
          value: formatQty(inward.quantity, inward.fabric.unit),
          emphasis: true,
        },
        showPrice && {
          label: "Rate",
          value: inward.rate === null ? "Bill pending" : formatMoney(inward.rate),
          unit: inward.rate === null ? undefined : `/${unit}`,
          tone: inward.rate === null ? "warning" : "default",
        },
        showPrice && {
          label: "Amount",
          value: inward.amount === null ? "—" : formatMoney(inward.amount),
        },
        { label: "Received", value: formatDate(inward.inwardDate) },
      ]}
      aside={
        <>
          <Panel id="purchase-record" title="Record">
            <DetailList>
              <DetailRow label="Entered">
                {formatDateTime(inward.createdAt)}
                {inward.createdBy ? <span className="block text-muted-foreground">by {inward.createdBy}</span> : null}
              </DetailRow>
              {inward.billed ? (
                <DetailRow label="Bill added">
                  {formatDateTime(inward.billed.at)}
                  {inward.billed.by ? <span className="block text-muted-foreground">by {inward.billed.by}</span> : null}
                </DetailRow>
              ) : null}
              <DetailRow label="Version">
                {inward.revision > 0 ? `${inward.revision + 1} (edited)` : "1 (original)"}
              </DetailRow>
            </DetailList>
          </Panel>
          <ActivityPanel kind="inward" id={inward.id} />
        </>
      }
    >
      <Panel id="purchase-details" title="Purchase details" description="What came in, from whom, and its bill.">
        <InfoCards>
          <InfoCard icon={Layers} label="Fabric" hint={<span className="font-mono">{inward.fabric.code}</span>}>
            <Link href={`/fabric/${inward.fabric.id}`} className="underline-offset-4 hover:underline">
              {inward.fabric.name}
              <ArrowUpRight aria-hidden className="ml-1 inline size-3.5 align-[-2px] text-muted-foreground" />
            </Link>
          </InfoCard>
          <InfoCard icon={Store} label="Supplier">
            {inward.supplier}
          </InfoCard>
          <InfoCard icon={FileText} label="Invoice / bill no.">
            {inward.invoiceRef}
          </InfoCard>
          <InfoCard icon={ReceiptText} label="Bill">
            {inward.billStatus === "PENDING" ? (
              <Pill tone="warning">Waiting for bill</Pill>
            ) : (
              <Pill tone="success">Billed</Pill>
            )}
          </InfoCard>
          <InfoCard icon={NotebookPen} label="Notes" wide>
            {inward.notes ? <span className="font-normal whitespace-pre-line">{inward.notes}</span> : null}
          </InfoCard>
        </InfoCards>
      </Panel>

      <PurchaseStock inward={inward} />

      {dialog === "edit" ? (
        <EditInwardDialog
          inward={inward}
          showPrice={showPrice}
          onOpenChange={close}
          // A new fabric, date, quantity or rate makes a new version: show that one.
          onSaved={(saved) => {
            if (saved.id !== inward.id) router.replace(`/fabric/purchases/${saved.id}`);
          }}
        />
      ) : null}
      {dialog === "bill" ? <AddBillDialog inward={inward} onOpenChange={close} /> : null}
      {dialog === "delete" ? (
        <DeleteDialog
          kind="inward"
          id={inward.id}
          title={`Delete purchase ${number}?`}
          confirmLabel="Delete purchase"
          onOpenChange={close}
          onDelete={async (reason, season) => {
            await remove.mutateAsync({ id: inward.id, reason, ...season });
            toast.success(`${number} deleted.`);
            setDialog(null);
          }}
          onUndone={(count) => toast.success(`${count} entries undone.`)}
        />
      ) : null}
    </DetailPage>
  );
}

/**
 * What this purchase did to stock: its entry, and for an edited or deleted purchase every version
 * and the entries that cancelled them. Balance is the fabric's stock after each entry.
 */
function PurchaseStock({ inward }: { inward: Inward }) {
  const [paging, setPaging] = useState({ page: 1, pageSize: PANEL_PAGE_SIZES[0] as number });
  const query = useMovements({ purchaseId: inward.id, ...paging });
  const data = query.data;

  return (
    <Panel
      id="purchase-stock"
      title="Stock entries"
      description="How this purchase moved stock, every version included. Balance is the fabric's stock after each entry."
      action={
        <Button variant="outline" size="sm" render={<Link href={`/fabric/ledger?fabric=${inward.fabric.id}`} />}>
          Open ledger
          <ArrowUpRight aria-hidden />
        </Button>
      }
    >
      {!data ? (
        <Skeleton className="h-32 rounded-lg" />
      ) : (
        <PanelTable pagination={panelPaging(paging, setPaging, data.total)}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Entry</TableHead>
                <TableHead className="hidden md:table-cell">Note</TableHead>
                <TableHead className="text-right">In</TableHead>
                <TableHead className="text-right">Out</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.movements.map((movement) => (
                <TableRow key={movement.id}>
                  <TableCell className="whitespace-nowrap">{formatDate(movement.date)}</TableCell>
                  <TableCell>
                    <Pill tone={movement.qtyIn > 0 ? "success" : "danger"}>{MOVEMENT_LABEL[movement.type]}</Pill>
                  </TableCell>
                  <TableCell className="hidden max-w-64 truncate text-muted-foreground md:table-cell">
                    {movement.reason ?? "—"}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap text-success tabular-nums">
                    {movement.qtyIn > 0 ? `+${formatQty(movement.qtyIn, inward.fabric.unit)}` : "—"}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap text-destructive tabular-nums">
                    {movement.qtyOut > 0 ? `−${formatQty(movement.qtyOut, inward.fabric.unit)}` : "—"}
                  </TableCell>
                  <TableCell className="hidden text-right font-medium whitespace-nowrap tabular-nums sm:table-cell">
                    {formatQty(movement.balance, inward.fabric.unit)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </PanelTable>
      )}
    </Panel>
  );
}
