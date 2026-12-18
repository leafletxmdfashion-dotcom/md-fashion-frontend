"use client";

import { ArrowUpRight, BadgeIndianRupee, PackageCheck, Pencil, Recycle, Shirt, Trash2 } from "lucide-react";
import Link from "next/link";

import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { FormAlert } from "@/components/form/form-alert";
import { StatCard, StatCardSkeleton } from "@/components/stat-card";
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
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate, todayISO } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";

import {
  useWastageEntries,
  useWastageEntry,
  type WastageEntry,
} from "../api/wastage.api";
import { cn } from "@/lib/utils";

import { pieces } from "../lib/format";
import { useIssueAbilities, type IssueAction } from "./issue-actions";
import { useSeason } from "@/features/seasons/season-context";

function statusOf(entry: WastageEntry) {
  if (entry.status === "REVERSED") return <StatusChip tone="danger">Deleted</StatusChip>;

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
      header: "Received",
      className: "hidden lg:table-cell",
      skeleton: { sub: true, width: "w-24" },
      cell: (entry) => {
        const share = entry.pieces > 0 ? Math.round((entry.progress.received / entry.pieces) * 100) : 0;

        return (
          <div className="grid min-w-32 gap-1">
            <div className="flex items-center gap-2">
              <div aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn("h-full rounded-full", share >= 100 ? "bg-success" : "bg-info")}
                  style={{ width: `${Math.min(share, 100)}%` }}
                />
              </div>
              <span className="w-14 text-right text-xs text-muted-foreground tabular-nums">
                {entry.progress.received}/{entry.pieces}
              </span>
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              {entry.progress.good} Good · {entry.progress.packed} packed
            </p>
          </div>
        );
      },
    },
    {
      id: "status",
      header: "Status",
      filter: {
        type: "enum",
        options: [
          { value: "POSTED", label: "Live" },
          { value: "REVERSED", label: "Deleted" },
        ],
      },
      skeleton: { width: "w-16" },
      cell: statusOf,
    },
  ];
}

/** What can be done to one entry, for the list's row menu and the entry's own buttons. */
function entryActions(entry: WastageEntry, can: ReturnType<typeof useIssueAbilities>, archive: boolean) {
  const live = entry.status === "POSTED" && !archive;
  const issue = live ? entry.issue : null;

  return {
    receive:
      issue && can.receive && entry.progress.received < entry.pieces
        ? ({ kind: "receive", issueId: issue.id, number: issue.number } as const)
        : null,
    edit: issue && can.correct ? ({ kind: "edit", issueId: issue.id, number: issue.number } as const) : null,
    remove: live && can.correct ? ({ kind: "delete-wastage", entryId: entry.id, code: entry.code } as const) : null,
  };
}

/** One entry: what was made, how far it has gone, and correcting it. */
export function WastageEntryDialog({
  id,
  onOpenChange,
  onOpenIssue,
  onAction,
}: {
  id: string;
  onOpenChange: (open: boolean) => void;
  onOpenIssue: (issueId: string) => void;
  /** Receive, edit or remove: the page closes this dialog and opens that one. */
  onAction: (action: IssueAction) => void;
}) {
  const { data: user } = useCurrentUser();
  const entry = useWastageEntry(id);
  const can = useIssueAbilities();
  const archive = Boolean(useSeason()?.archive);
  const showMoney = hasPermission(user, "costing.view");
  const data = entry.data;
  const actions = data ? entryActions(data, can, archive) : null;
  const steps = data
    ? [
        { label: "Made", value: data.pieces },
        { label: "Received", value: data.progress.received },
        { label: "Good", value: data.progress.good },
        { label: "Packed", value: data.progress.packed },
      ]
    : [];

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-h-[calc(100dvh-3rem)] sm:max-w-xl">
        <DialogHeader className="gap-1.5 border-b px-4 py-4 pr-12 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="text-base font-semibold">
              {data ? `${data.code} · ${data.article.name}` : "Wastage entry"}
            </DialogTitle>
            {data ? statusOf(data) : null}
          </div>
          <DialogDescription className="text-[13px]">
            {data
              ? `${formatDate(data.date)} · lot ${data.lot.lotNumber} · by ${data.createdBy}`
              : "Loading the entry…"}
          </DialogDescription>
        </DialogHeader>

        {!data ? (
          <div className="p-4 sm:p-6">
            <Skeleton className="h-48" />
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto overscroll-contain px-4 py-5 text-[13px] sm:px-6">
            {data.reversal ? (
              <FormAlert>
                Deleted {formatDate(todayISO(new Date(data.reversal.at)))}
                {data.reversal.by ? ` by ${data.reversal.by}` : ""}: {data.reversal.reason}
              </FormAlert>
            ) : null}

            {/* How far these pieces have gone, left to right. */}
            <dl className="grid grid-cols-4 divide-x overflow-hidden rounded-xl border bg-card">
              {steps.map((step, index) => (
                <div key={step.label} className="px-3 py-2.5">
                  <dt className="text-xs text-muted-foreground">{step.label}</dt>
                  <dd
                    className={cn(
                      "mt-0.5 text-lg leading-tight font-semibold tabular-nums",
                      index > 0 && step.value === 0 && "font-normal text-muted-foreground",
                    )}
                  >
                    {step.value}
                  </dd>
                </div>
              ))}
            </dl>

            {data.issue ? (
              <section className="grid gap-2">
                <h3 className="text-sm font-semibold">Stitching</h3>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      <Shirt aria-hidden className="size-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-medium wrap-break-word">{data.issue.teamName}</p>
                      <p className="text-xs text-muted-foreground">
                        {data.issue.operation}
                        {data.issue.ratePending ? <span className="font-medium text-warning"> · rate pending</span> : null}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {actions?.receive ? (
                      <Button type="button" size="sm" onClick={() => onAction(actions.receive!)}>
                        <PackageCheck aria-hidden />
                        Receive pieces
                      </Button>
                    ) : null}
                    <Button type="button" variant="outline" size="sm" onClick={() => onOpenIssue(data.issue!.id)}>
                      Open {data.issue.code}
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {data.issue.ratePending && actions?.edit
                    ? "No rate yet, so nothing is paid for these pieces. Set it in Edit."
                    : `Receipts for these pieces are kept on ${data.issue.code}.`}
                </p>
              </section>
            ) : null}

            <section className="grid gap-2">
              <h3 className="text-sm font-semibold">Pieces made</h3>
              <div className="overflow-hidden rounded-xl border">
                <table className="w-full">
                  <thead className="bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 text-left font-medium">Size</th>
                      <th className="px-4 py-2 text-right font-medium">Pieces</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y border-t">
                    {data.lines.map((line) => (
                      <tr key={line.size}>
                        <td className="px-4 py-2 font-medium">{line.size}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{line.quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t bg-muted/30 font-semibold">
                    <tr>
                      <td className="px-4 py-2">Total</td>
                      <td className="px-4 py-2 text-right tabular-nums">{data.pieces}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            {data.source || data.notes ? (
              <dl className="grid gap-2 rounded-xl border bg-card px-4 py-3">
                {data.source ? (
                  <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5">
                    <dt className="text-muted-foreground">Made from</dt>
                    <dd className="font-medium wrap-break-word">{data.source.label}</dd>
                  </div>
                ) : null}
                {data.notes ? (
                  <div className={cn("grid gap-0.5", data.source && "border-t pt-2")}>
                    <dt className="text-muted-foreground">Notes</dt>
                    <dd className="whitespace-pre-line">{data.notes}</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}

          </div>
        )}

        <DialogFooter className="border-t bg-surface-subtle px-4 py-3 sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            {data && showMoney ? (
              <Button variant="ghost" render={<Link href={`/costing/${data.lot.id}`} />} nativeButton={false}>
                Cost sheet
                <ArrowUpRight aria-hidden />
              </Button>
            ) : null}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            {actions?.remove ? (
              <Button
                type="button"
                variant="outline"
                className="text-destructive hover:text-destructive"
                onClick={() => onAction(actions.remove!)}
              >
                <Trash2 aria-hidden />
                Delete
              </Button>
            ) : null}
            {actions?.edit ? (
              <Button type="button" variant="outline" onClick={() => onAction(actions.edit!)}>
                <Pencil aria-hidden />
                {data?.issue?.ratePending ? "Edit and set rate" : "Edit"}
              </Button>
            ) : null}
            <Button type="button" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The Wastage tab: items made from wastage, each a lot of its own. */
export function WastageTab({
  canMake,
  onOpen,
  onOpenIssue,
  onAction,
}: {
  canMake: boolean;
  onOpen: (entryId: string) => void;
  onOpenIssue: (issueId: string) => void;
  onAction: (action: IssueAction) => void;
}) {
  const cols = columns();
  const table = useDataTableState(cols, ["stage", "ratePending"]);
  const season = useSeason();
  const can = useIssueAbilities();
  const archive = Boolean(season?.archive);
  const { stage, ratePending, status } = table.filters;
  const view = ratePending === "1" ? "RATE" : status === "REVERSED" ? "DELETED" : stage || "ALL";
  const show = (next: string) =>
    table.setFilters({
      stage: ["WITH_TEAM", "TO_PACK", "DONE"].includes(next) ? next : "",
      ratePending: next === "RATE" ? "1" : "",
      status: next === "DELETED" ? "REVERSED" : "",
    });
  const entries = useWastageEntries({ ...table.params, ...(season?.season ? { seasonId: season.season.id } : {}), page: table.page, pageSize: table.pageSize });
  const data = entries.data;

  return (
    <div className="grid gap-4">
      {!data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>
      ) : (
        <div role="group" aria-label="Made from wastage totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Pieces made"
            icon={Recycle}
            value={data.pieces.toLocaleString("en-IN")}
            context="deleted entries left out"
          />
          <StatCard
            label="Different items"
            icon={Shirt}
            value={data.items.toLocaleString("en-IN")}
            context="each entry is a lot of its own"
          />
          <StatCard
            label="With teams"
            icon={PackageCheck}
            value={data.withTeam.toLocaleString("en-IN")}
            context="pieces still to come back"
            onClick={() => show("WITH_TEAM")}
          />
          <StatCard
            label="Rate pending"
            icon={BadgeIndianRupee}
            value={data.ratePending.toLocaleString("en-IN")}
            tone={data.ratePending > 0 ? "warning" : "default"}
            context={data.ratePending === 1 ? "entry not paid yet" : "entries not paid yet"}
            onClick={() => show("RATE")}
          />
        </div>
      )}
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
        searchPlaceholder="Search item, lot, team, worker, work, WU- or SI-no…"
        toolbarStart={
          <SegmentedControl
            aria-label="Show"
            value={view}
            onValueChange={show}
            options={[
              { value: "ALL", label: "All" },
              { value: "WITH_TEAM", label: "With team" },
              { value: "TO_PACK", label: "To pack" },
              { value: "DONE", label: "Done" },
              { value: "RATE", label: "Rate pending" },
              { value: "DELETED", label: "Deleted" },
            ]}
          />
        }
        isEmpty={Object.keys(table.params).length === 0}
        empty={{
          icon: Recycle,
          title: "Nothing made from wastage yet",
          description: canMake
            ? "Use Make from wastage to list the items stitched from leftover pieces."
            : "Items made from wastage appear here.",
        }}
        onRowClick={(entry) => onOpen(entry.id)}
        rowActions={(entry) => {
          const actions = entryActions(entry, can, archive);
          const issue = entry.issue;

          return (
            <RowMenuItems
              items={[
                { group: "open", label: `View ${entry.code}`, onSelect: () => onOpen(entry.id) },
                {
                  group: "workflow",
                  label: "Receive pieces",
                  icon: PackageCheck,
                  onSelect: () => actions.receive && onAction(actions.receive),
                  hidden: !actions.receive,
                },
                {
                  group: "goto",
                  label: `Open issue ${issue?.code ?? ""}`,
                  onSelect: () => issue && onOpenIssue(issue.id),
                  hidden: !issue,
                },
                {
                  group: "edit",
                  label: issue?.ratePending ? "Edit and set rate" : "Edit",
                  onSelect: () => actions.edit && onAction(actions.edit),
                  hidden: !actions.edit,
                },
                {
                  group: "delete",
                  label: "Delete",
                  onSelect: () => actions.remove && onAction(actions.remove),
                  hidden: !actions.remove,
                },
              ]}
            />
          );
        }}
      />
    </div>
  );
}
