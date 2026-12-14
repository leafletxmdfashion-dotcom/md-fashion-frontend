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
import { canCorrect } from "@/features/auth/lib/permissions";
import { formatDate } from "@/features/fabric/lib/format";
import { Panel, Pill } from "@/features/seasons/season-ui";
import { pieces } from "@/features/stitching/lib/format";
import { formatDateTime } from "@/lib/dates";

import { DispatchDialog } from "./godown-page";
import { dispatchNumber, useDeleteDispatch, useDispatch, type Dispatch } from "./godown.api";

const BACK = { href: "/godown?tab=dispatches", label: "Dispatches" };

function statusOf(dispatch: Dispatch) {
  if (dispatch.replacedById) return <Pill>Older version</Pill>;
  if (dispatch.status === "REVERSED") return <Pill tone="danger">Deleted</Pill>;

  return (
    <>
      <Pill tone="success">Dispatched</Pill>
      {dispatch.revision > 0 ? <Pill tone="info">Edited</Pill> : null}
    </>
  );
}

/** Edit or delete a dispatch opened from a list: loads it, then shows the form or the delete check. */
export function DispatchFix({ id, action, onDone }: { id: string; action: "edit" | "delete"; onDone: () => void }) {
  const query = useDispatch(id);
  const remove = useDeleteDispatch();
  const close = (open: boolean) => {
    if (!open) onDone();
  };

  if (!query.data) return null;

  const dispatch = query.data;
  const number = dispatchNumber(dispatch.number);

  return action === "edit" ? (
    <DispatchDialog articleId="" editing={dispatch} onOpenChange={close} />
  ) : (
    <DeleteDialog
      kind="dispatch"
      id={dispatch.id}
      title={`Delete dispatch ${number}?`}
      confirmLabel="Delete dispatch"
      onOpenChange={close}
      onDelete={async (reason) => {
        await remove.mutateAsync({ id: dispatch.id, reason });
        toast.success(`${number} deleted; its pieces are back in the godown.`);
        onDone();
      }}
    />
  );
}

/** One dispatch: who it went to, the pieces per item and size, and its history; Edit and Delete. */
export function DispatchPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: user } = useCurrentUser();
  const query = useDispatch(id);
  const remove = useDeleteDispatch();
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  if (!query.data) {
    return (
      <DetailState
        title="Dispatch"
        back={BACK}
        isPending={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const dispatch = query.data;
  const number = dispatchNumber(dispatch.number);
  const editable = dispatch.status === "POSTED" && canCorrect(user, "godown.manage", dispatch);
  const items = new Set(dispatch.lines.map((line) => line.article.id)).size;

  return (
    <DetailPage
      title={`Dispatch ${number}`}
      status={statusOf(dispatch)}
      subtitle={`${dispatch.party} · ${formatDate(dispatch.date)}`}
      back={BACK}
      actions={
        editable ? (
          <>
            <Button variant="outline" onClick={() => setDialog("edit")}>
              <Pencil aria-hidden />
              Edit
            </Button>
            <ActionMenu
              label={`More actions for ${number}`}
              items={[{ group: "delete", label: "Delete", icon: Trash2, onSelect: () => setDialog("delete") }]}
            />
          </>
        ) : null
      }
      banner={
        dispatch.replacedById ? (
          <DetailBanner
            icon={History}
            title="This is an older version of the dispatch"
            action={{ href: `/godown/dispatches/${dispatch.replacedById}`, label: "Open current version" }}
          >
            It was edited on {formatDateTime(dispatch.reversal!.at)}
            {dispatch.reversal!.by ? ` by ${dispatch.reversal!.by}` : ""}. It no longer counts in godown stock.
          </DetailBanner>
        ) : dispatch.reversal ? (
          <DetailBanner tone="danger" icon={Trash2} title="This dispatch was deleted">
            {formatDateTime(dispatch.reversal.at)}
            {dispatch.reversal.by ? ` by ${dispatch.reversal.by}` : ""}
            {dispatch.reversal.reason ? ` · ${dispatch.reversal.reason}` : ""}. Its pieces went back into the godown.
          </DetailBanner>
        ) : null
      }
      metrics={[
        { label: "Pieces", value: dispatch.pieces.toLocaleString("en-IN"), emphasis: true },
        { label: "Items", value: String(items) },
        { label: "Dispatched", value: formatDate(dispatch.date) },
      ]}
      aside={<ActivityPanel kind="dispatch" id={dispatch.id} />}
    >
      <Panel
        id="dispatch-lines"
        title="Pieces sent"
        description={`${pieces(dispatch.pieces)} in ${dispatch.lines.length} ${dispatch.lines.length === 1 ? "line" : "lines"}.`}
      >
        <ul className="grid divide-y rounded-lg border text-[13px]">
          {dispatch.lines.map((line) => (
            <li key={`${line.article.id}|${line.sizeLabel}`}>
              <Link
                href={`/godown/${line.article.id}`}
                className="grid grid-cols-[minmax(0,1fr)_4rem_auto] items-center gap-3 px-4 py-2.5 outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
              >
                <span className="min-w-0 truncate font-medium">{line.article.name}</span>
                <span className="text-muted-foreground">{line.sizeLabel}</span>
                <span className="font-medium tabular-nums">{pieces(line.quantity)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel id="dispatch-details" title="Details">
        <DetailList>
          <DetailRow label="Party">{dispatch.party}</DetailRow>
          <DetailRow label="Challan no.">{dispatch.challan ?? "—"}</DetailRow>
          <DetailRow label="Notes">{dispatch.notes ?? "—"}</DetailRow>
          <DetailRow label="Entered">
            {formatDateTime(dispatch.createdAt)} by {dispatch.createdBy}
          </DetailRow>
          {dispatch.revision > 0 ? <DetailRow label="Version">{dispatch.revision + 1}</DetailRow> : null}
        </DetailList>
      </Panel>

      {dialog === "edit" ? (
        <DispatchDialog
          articleId=""
          editing={dispatch}
          onOpenChange={close}
          // A new date or new pieces make a new version: show that one.
          onSaved={(saved) => {
            if (saved.id !== dispatch.id) router.replace(`/godown/dispatches/${saved.id}`);
          }}
        />
      ) : null}
      {dialog === "delete" ? (
        <DeleteDialog
          kind="dispatch"
          id={dispatch.id}
          title={`Delete dispatch ${number}?`}
          confirmLabel="Delete dispatch"
          onOpenChange={close}
          onDelete={async (reason) => {
            await remove.mutateAsync({ id: dispatch.id, reason });
            toast.success(`${number} deleted; its pieces are back in the godown.`);
            setDialog(null);
          }}
        />
      ) : null}
    </DetailPage>
  );
}
