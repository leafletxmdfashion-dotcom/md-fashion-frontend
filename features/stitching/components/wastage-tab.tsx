"use client";

import { Loader2, Recycle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { Field } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RowMenuItems } from "@/components/row-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate, todayISO } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";
import { ApiError } from "@/lib/api-client";

import {
  useReverseWastage,
  useWastageEntries,
  useWastageEntry,
  type WastageEntry,
} from "../api/wastage.api";
import { pieces } from "../lib/format";
import { useSeason } from "@/features/seasons/season-context";

function statusOf(entry: WastageEntry) {
  if (entry.status === "REVERSED") return <StatusChip tone="danger">Reversed</StatusChip>;

  if (entry.progress.received < entry.pieces) return <StatusChip tone="warning">With team</StatusChip>;

  if (entry.progress.packed < entry.progress.good) return <StatusChip tone="neutral">To pack</StatusChip>;

  return <StatusChip tone="success">Done</StatusChip>;
}

function columns(): DataColumn<WastageEntry>[] {
  return [
    {
      id: "date",
      header: "Date",
      className: "hidden sm:table-cell",
      skeleton: { width: "w-20" },
      cell: (entry) => <span className="whitespace-nowrap text-muted-foreground">{formatDate(entry.date)}</span>,
    },
    {
      id: "number",
      header: "No.",
      skeleton: { width: "w-16" },
      cell: (entry) => <span className="font-mono text-xs">{entry.code}</span>,
    },
    {
      id: "item",
      header: "Item made",
      hideable: false,
      skeleton: { sub: true, width: "w-28" },
      cell: (entry) => (
        <>
          <p className="font-medium">{entry.article.name}</p>
          <p className="text-xs text-muted-foreground">
            {entry.lot.lotNumber} · {pieces(entry.pieces)}
          </p>
        </>
      ),
    },
    {
      id: "team",
      header: "Jogadi",
      className: "hidden sm:table-cell",
      skeleton: { sub: true, width: "w-24" },
      cell: (entry) =>
        entry.issue ? (
          <>
            <p>{entry.issue.teamName}</p>
            <p className="text-xs text-muted-foreground">
              {entry.issue.operation}
              {entry.issue.rate !== null ? ` · ${moneyText(entry.issue.rate)}/pc` : ""}
              {entry.issue.ratePending && entry.status === "POSTED" ? (
                <span className="font-medium text-warning"> · rate pending</span>
              ) : null}
            </p>
          </>
        ) : null,
    },
    {
      id: "progress",
      header: "Received · Good · Packed",
      align: "right",
      className: "hidden lg:table-cell",
      skeleton: { width: "w-20" },
      cell: (entry) => (
        <span className="tabular-nums">
          {entry.progress.received} · {entry.progress.good} · {entry.progress.packed}
        </span>
      ),
    },
    {
      id: "status",
      header: "Status",
      filter: {
        type: "enum",
        options: [
          { value: "POSTED", label: "Posted" },
          { value: "REVERSED", label: "Reversed" },
        ],
      },
      skeleton: { width: "w-16" },
      cell: statusOf,
    },
  ];
}

/** One entry: what was made, how far it has gone, and reversing it. */
export function WastageEntryDialog({
  id,
  onOpenChange,
  onOpenIssue,
}: {
  id: string;
  onOpenChange: (open: boolean) => void;
  onOpenIssue: (issueId: string) => void;
}) {
  const { data: user } = useCurrentUser();
  const entry = useWastageEntry(id);
  const reverse = useReverseWastage();
  const [reversing, setReversing] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const canReverse = hasPermission(user, "stitching.reverse");
  const showMoney = hasPermission(user, "costing.view");
  const data = entry.data;

  const submit = async () => {
    if (reason.trim().length < 3) return setError("Give a reason (at least 3 characters).");

    try {
      const done = await reverse.mutateAsync({ id, reason: reason.trim() });

      toast.success(`${done.code} reversed. Its lot is cancelled and the issue undone.`);
      setReversing(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not reverse.");
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{data ? `${data.code} · ${data.article.name}` : "Wastage entry"}</DialogTitle>
          <DialogDescription>
            {data
              ? `${formatDate(data.date)} · lot ${data.lot.lotNumber} · by ${data.createdBy}`
              : "Loading the entry…"}
          </DialogDescription>
        </DialogHeader>

        {!data ? (
          <Skeleton className="h-48" />
        ) : (
          <div className="grid gap-5 text-[13px]">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted-foreground">Status</dt>
                <dd className="mt-0.5">{statusOf(data)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Received · Good · Packed</dt>
                <dd className="mt-0.5 font-medium tabular-nums">
                  {data.progress.received} · {data.progress.good} · {data.progress.packed} of {data.pieces}
                </dd>
              </div>
            </dl>

            <section className="rounded-lg border sm:max-w-sm">
              <h3 className="border-b px-3 py-2 text-xs font-medium text-muted-foreground">Pieces made</h3>
              <table className="w-full">
                <tbody className="divide-y">
                  {data.lines.map((line) => (
                    <tr key={line.size}>
                      <td className="px-3 py-1.5 font-medium">{line.size}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{line.quantity}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="px-3 py-1.5">Total</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{data.pieces}</td>
                  </tr>
                </tbody>
              </table>
            </section>

            {data.issue ? (
              <p className="text-muted-foreground">
                Issued as{" "}
                <button
                  type="button"
                  className="font-medium text-link hover:underline"
                  onClick={() => onOpenIssue(data.issue!.id)}
                >
                  {data.issue.code}
                </button>{" "}
                to {data.issue.teamName} for {data.issue.operation.toLowerCase()}
                {data.issue.ratePending ? " · rate pending" : ""}. Receive it there.
              </p>
            ) : null}
            {showMoney ? (
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                render={<Link href={`/costing/${data.lot.id}`} />}
                nativeButton={false}
              >
                Cost sheet
              </Button>
            ) : null}

            {data.notes ? <p className="rounded-md bg-muted px-3 py-2">{data.notes}</p> : null}

            {data.reversal ? (
              <FormAlert>
                Reversed {formatDate(todayISO(new Date(data.reversal.at)))}
                {data.reversal.by ? ` by ${data.reversal.by}` : ""}: {data.reversal.reason}
              </FormAlert>
            ) : null}

            {reversing ? (
              <div className="grid gap-3 rounded-lg border p-3">
                {error ? <FormAlert>{error}</FormAlert> : null}
                <Field
                  id="wastage-reverse-reason"
                  label="Why reverse?"
                  description="The new lot is cancelled and its issue undone."
                >
                  <Textarea
                    id="wastage-reverse-reason"
                    rows={2}
                    maxLength={500}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </Field>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setReversing(false)}>
                    Keep it
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={reverse.isPending}
                    onClick={() => void submit()}
                  >
                    {reverse.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                    Reverse {data.code}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}

        <DialogFooter>
          {data && canReverse && data.status === "POSTED" && !reversing ? (
            data.reversible ? (
              <Button type="button" variant="outline" onClick={() => setReversing(true)}>
                Reverse…
              </Button>
            ) : (
              <p className="mr-auto text-xs text-muted-foreground">
                Pieces have been received, so it can no longer be reversed. Reverse those receipts first.
              </p>
            )
          ) : null}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The Wastage tab: items made from wastage, each a lot of its own. */
export function WastageTab({
  canMake,
  onMake,
  onOpen,
}: {
  canMake: boolean;
  onMake: () => void;
  onOpen: (entryId: string) => void;
}) {
  const cols = columns();
  const table = useDataTableState(cols);
  const season = useSeason();
  const entries = useWastageEntries({ ...table.params, ...(season?.season ? { seasonId: season.season.id } : {}), page: table.page, pageSize: table.pageSize });
  const data = entries.data;

  return (
    <div className="grid gap-4">
      <DataTable
        id="wastage-entries"
        columns={cols}
        rows={data?.entries}
        rowId={(entry) => entry.id}
        total={data?.total}
        state={table}
        isFetching={entries.isFetching}
        isPlaceholderData={entries.isPlaceholderData}
        error={entries.error}
        onRetry={() => void entries.refetch()}
        searchLabel="Search items made from wastage"
        searchPlaceholder="Search item, lot, team, WU-no…"
        isEmpty={Object.keys(table.params).length === 0}
        empty={{
          icon: Recycle,
          title: "Nothing made from wastage yet",
          description: canMake
            ? "Use Make from wastage to list the items stitched from leftover pieces."
            : "Items made from wastage appear here.",
        }}
        toolbarEnd={
          canMake ? (
            <Button variant="outline" onClick={onMake}>
              <Recycle aria-hidden />
              Make from wastage
            </Button>
          ) : null
        }
        onRowClick={(entry) => onOpen(entry.id)}
        rowActions={(entry) => (
          <RowMenuItems items={[{ group: "open", label: `View ${entry.code}`, onSelect: () => onOpen(entry.id) }]} />
        )}
      />
      {data && data.total > 0 ? (
        <p className="text-xs text-muted-foreground">
          {pieces(data.pieces)} of {data.items} {data.items === 1 ? "item" : "items"} made from wastage (reversed entries
          left out).
        </p>
      ) : null}
    </div>
  );
}
