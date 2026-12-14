"use client";

import { History, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { DeleteDialog } from "@/components/corrections/delete-dialog";
import { ActivityPanel, DetailBanner, DetailPage, DetailState } from "@/components/detail/detail-page";
import { DetailList, DetailRow } from "@/components/detail-list";
import { ActionMenu } from "@/components/row-menu";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { canCorrect, hasPermission } from "@/features/auth/lib/permissions";
import { formatDate } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";
import { useSeason } from "@/features/seasons/season-context";
import { Panel, Pill } from "@/features/seasons/season-ui";
import { pieces } from "@/features/stitching/lib/format";
import { formatDateTime } from "@/lib/dates";

import { useDeleteImport, useImport, type VendorImportDetail } from "./godown.api";
import { ImportDialog } from "./imports";

const BACK = { href: "/godown?tab=imports", label: "Imports" };

function statusOf(bill: VendorImportDetail) {
  if (bill.replacedById) return <Pill>Older version</Pill>;
  if (bill.status === "REVERSED") return <Pill tone="danger">Deleted</Pill>;

  return (
    <>
      <Pill tone="success">In the godown</Pill>
      {bill.revision > 0 ? <Pill tone="info">Edited</Pill> : null}
    </>
  );
}

/** Edit or delete a bill opened from a list: loads it, then shows the form or the delete check. */
export function ImportFix({ id, action, onDone }: { id: string; action: "edit" | "delete"; onDone: () => void }) {
  const query = useImport(id);
  const remove = useDeleteImport();
  const close = (open: boolean) => {
    if (!open) onDone();
  };

  if (!query.data) return null;

  const bill = query.data;

  return action === "edit" ? (
    <ImportDialog editing={bill} onOpenChange={close} onDone={onDone} />
  ) : (
    <DeleteDialog
      kind="import"
      id={bill.id}
      title={`Delete import ${bill.code}?`}
      confirmLabel="Delete import"
      onOpenChange={close}
      onDelete={async (reason) => {
        await remove.mutateAsync({ id: bill.id, reason });
        toast.success(`${bill.code} deleted; its pieces are out of the godown.`);
        onDone();
      }}
      onUndone={(count) => toast.success(`${count} entries undone.`)}
    />
  );
}

/** One vendor bill: the items and sizes it brought in, at what rate, and its history; Edit and Delete. */
export function ImportPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const season = useSeason();
  const { data: user } = useCurrentUser();
  const query = useImport(id, season?.archive ? season.season?.id : undefined);
  const remove = useDeleteImport();
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  if (!query.data) {
    return (
      <DetailState
        title="Vendor import"
        back={BACK}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const bill = query.data;
  const showMoney = hasPermission(user, "costing.view");
  const editable = bill.status === "POSTED" && !season?.archive && canCorrect(user, "godown.import", bill);

  return (
    <DetailPage
      title={`Import ${bill.code}`}
      status={statusOf(bill)}
      subtitle={`${bill.vendor} · ${formatDate(bill.date)}`}
      back={BACK}
      actions={
        editable ? (
          <>
            <Button variant="outline" onClick={() => setDialog("edit")}>
              <Pencil aria-hidden />
              Edit
            </Button>
            <ActionMenu
              label={`More actions for ${bill.code}`}
              items={[{ group: "delete", label: "Delete", icon: Trash2, onSelect: () => setDialog("delete") }]}
            />
          </>
        ) : null
      }
      banner={
        bill.replacedById && bill.reversal ? (
          <DetailBanner
            icon={History}
            title="This is an older version of the bill"
            action={{ href: `/godown/imports/${bill.replacedById}`, label: "Open current version" }}
          >
            It was edited on {formatDateTime(bill.reversal.at)}
            {bill.reversal.by ? ` by ${bill.reversal.by}` : ""}. It no longer counts in godown stock.
          </DetailBanner>
        ) : bill.reversal ? (
          <DetailBanner tone="danger" icon={Trash2} title="This import was deleted">
            {formatDateTime(bill.reversal.at)}
            {bill.reversal.by ? ` by ${bill.reversal.by}` : ""}
            {bill.reversal.reason ? ` · ${bill.reversal.reason}` : ""}. Its pieces were taken back out of the godown.
          </DetailBanner>
        ) : null
      }
      metrics={[
        { label: "Pieces", value: bill.pieces.toLocaleString("en-IN"), emphasis: true },
        { label: "Items", value: String(bill.items) },
        showMoney && bill.amount !== null && { label: "Bill total", value: moneyText(bill.amount) },
        { label: "Received", value: formatDate(bill.date) },
      ]}
      aside={<ActivityPanel kind="import" id={bill.id} />}
    >
      <Panel
        id="import-lines"
        title="Items on the bill"
        description={`${pieces(bill.pieces)} in ${bill.lines.length} ${bill.lines.length === 1 ? "line" : "lines"}.`}
      >
        <ul className="grid divide-y rounded-lg border text-[13px]">
          {bill.lines.map((line) => (
            <li key={`${line.article.id}|${line.sizeLabel}`}>
              <Link
                href={`/godown/${line.article.id}`}
                className={
                  showMoney
                    ? "grid grid-cols-[minmax(0,1fr)_4rem_auto_auto] items-center gap-3 px-4 py-2.5 outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
                    : "grid grid-cols-[minmax(0,1fr)_4rem_auto] items-center gap-3 px-4 py-2.5 outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
                }
              >
                <span className="min-w-0 truncate font-medium">{line.article.name}</span>
                <span className="text-muted-foreground">{line.sizeLabel}</span>
                <span className="font-medium tabular-nums">
                  {pieces(line.quantity)}
                  {showMoney && line.rate !== null ? (
                    <span className="font-normal text-muted-foreground"> × {moneyText(line.rate)}</span>
                  ) : null}
                </span>
                {showMoney ? <span className="tabular-nums">{line.amount !== null ? moneyText(line.amount) : "—"}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel id="import-details" title="Details">
        <DetailList>
          <DetailRow label="Vendor">{bill.vendor}</DetailRow>
          <DetailRow label="Bill no.">{bill.billNo ?? "—"}</DetailRow>
          <DetailRow label="Notes">{bill.notes ?? "—"}</DetailRow>
          <DetailRow label="Entered">
            {formatDateTime(bill.createdAt)} by {bill.createdBy}
          </DetailRow>
          {bill.revision > 0 ? <DetailRow label="Version">{bill.revision + 1}</DetailRow> : null}
        </DetailList>
      </Panel>

      {dialog === "edit" ? (
        <ImportDialog
          editing={bill}
          onOpenChange={close}
          // A new date or new lines make a new version: show that one.
          onDone={(savedId) => {
            if (savedId !== bill.id) router.replace(`/godown/imports/${savedId}`);
          }}
        />
      ) : null}
      {dialog === "delete" ? (
        <DeleteDialog
          kind="import"
          id={bill.id}
          title={`Delete import ${bill.code}?`}
          confirmLabel="Delete import"
          onOpenChange={close}
          onDelete={async (reason) => {
            await remove.mutateAsync({ id: bill.id, reason });
            toast.success(`${bill.code} deleted; its pieces are out of the godown.`);
            setDialog(null);
          }}
          onUndone={(count) => toast.success(`${count} entries undone.`)}
        />
      ) : null}
    </DetailPage>
  );
}
