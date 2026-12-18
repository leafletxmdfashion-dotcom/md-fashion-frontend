"use client";

import { CalendarDays, PackageCheck, Scissors, UsersRound, Wallet } from "lucide-react";

import { ActionMenu } from "@/components/row-menu";
import { ErrorState } from "@/components/states";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";
import { useSeason } from "@/features/seasons/season-context";
import { factoryDay } from "@/lib/dates";
import { cn } from "@/lib/utils";

import { useIssue } from "../hooks/use-stitching";
import { issueNumber, lineLabel, receiptNumber } from "../lib/format";
import type { IssueDetail, Receipt } from "../types/stitching.types";
import { useIssueAbilities, type IssueAction } from "./issue-actions";
import { RateHistory } from "./set-rate-form";

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-2.5">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        {title}
        {count === undefined ? null : (
          <span className="rounded-full bg-muted px-1.5 text-xs font-medium text-muted-foreground tabular-nums">
            {count}
          </span>
        )}
      </h3>
      {children}
    </section>
  );
}

/** One fact about the issue: a small icon, what it is, and its value. */
function Fact({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof CalendarDays;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <Icon aria-hidden className="size-3.5" />
      </span>
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-[13px] font-medium wrap-break-word">{children}</dd>
      </div>
    </div>
  );
}

/** How far the work has come back: one bar, three counts. */
function Progress({ issued, received, holding }: { issued: number; received: number; holding: number }) {
  const share = issued > 0 ? Math.round((received / issued) * 100) : 0;

  return (
    <div className="grid gap-3 rounded-xl border bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">
          <span className="text-xl font-semibold text-foreground tabular-nums">{received}</span> of{" "}
          <span className="font-medium text-foreground tabular-nums">{issued}</span> pieces back
        </p>
        <span className="text-[13px] font-medium tabular-nums">{share}%</span>
      </div>
      <div
        role="progressbar"
        aria-label="Pieces received back"
        aria-valuemin={0}
        aria-valuemax={issued}
        aria-valuenow={received}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-success" style={{ width: `${share}%` }} />
      </div>
      <dl className="grid grid-cols-3 gap-3 text-[13px]">
        {[
          { label: "Issued", value: issued },
          { label: "Received", value: received },
          { label: "With team", value: holding, strong: holding > 0 },
        ].map((item) => (
          <div key={item.label}>
            <dt className="text-xs text-muted-foreground">{item.label}</dt>
            <dd className={cn("font-semibold tabular-nums", item.strong && "text-warning")}>
              {item.value} <span className="text-xs font-normal text-muted-foreground">pcs</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ReceiptCard({
  receipt,
  issue,
  nameOf,
  menu,
}: {
  receipt: Receipt;
  issue: IssueDetail;
  nameOf: (karigarId: string) => string;
  menu: React.ReactNode;
}) {
  const rework = receipt.lines.reduce((sum, line) => sum + line.rework, 0);
  const reject = receipt.lines.reduce((sum, line) => sum + line.reject, 0);
  const deleted = receipt.status === "REVERSED";
  const unpaid = receipt.participants.filter((person) => !person.included);
  const added = receipt.participants.filter((person) => person.source === "ADDED");

  return (
    <article className={cn("overflow-hidden rounded-xl border bg-card", deleted && "opacity-70")}>
      <header className="flex items-center gap-2 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono text-xs font-medium">{receiptNumber(receipt.number)}</span>
            <span className="text-xs text-muted-foreground">{formatDate(receipt.date)}</span>
            {deleted ? <StatusChip tone="danger">Deleted</StatusChip> : null}
          </p>
          <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px]">
            <span>
              <span className="font-semibold text-success tabular-nums">{receipt.good}</span> Good
            </span>
            {rework > 0 ? (
              <span>
                <span className="font-semibold text-warning tabular-nums">{rework}</span> rework
              </span>
            ) : null}
            {reject > 0 ? (
              <span>
                <span className="font-semibold text-destructive tabular-nums">{reject}</span> reject
              </span>
            ) : null}
          </p>
        </div>
        {menu}
      </header>

      <ul className="grid gap-1 border-t px-4 py-2.5 text-[13px]">
        {receipt.lines.map((line) => (
          <li key={`${line.colour}-${line.sizeLabel}`} className="flex justify-between gap-3">
            <span className="text-muted-foreground">{lineLabel(line.colour, line.sizeLabel)}</span>
            <span className="text-right tabular-nums">
              {line.good} Good
              {line.rework ? <span className="text-warning"> · {line.rework} rework</span> : null}
              {line.reject ? (
                <span className="text-destructive">
                  {" "}
                  · {line.reject} reject ({line.rejectReason})
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>

      {receipt.earning !== null ? (
        <p className="border-t bg-muted/30 px-4 py-2 text-[13px] text-muted-foreground">
          Paid <span className="font-semibold text-foreground">{moneyText(receipt.earning)}</span>
          {receipt.allocations && receipt.allocations.length > 0
            ? `: ${receipt.allocations.map((item) => `${nameOf(item.karigarId)} ${moneyText(item.amount)}`).join(", ")}`
            : ""}
        </p>
      ) : issue.ratePending && !deleted && receipt.good > 0 ? (
        <p className="border-t bg-muted/30 px-4 py-2 text-[13px] text-warning">Not paid yet: the rate is pending.</p>
      ) : null}
      {unpaid.length > 0 || added.length > 0 ? (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">
          {[
            unpaid.length > 0 ? `Not paid for this receipt: ${unpaid.map((person) => person.name).join(", ")}` : "",
            added.length > 0 ? `Added for this receipt: ${added.map((person) => person.name).join(", ")}` : "",
          ]
            .filter(Boolean)
            .join(". ")}
          .
        </p>
      ) : null}
      {receipt.reversal ? (
        <p className="border-t px-4 py-2 text-xs text-destructive">
          Deleted by {receipt.reversal.by ?? "someone"}
          {receipt.reversal.reason ? `: ${receipt.reversal.reason}` : ""}
        </p>
      ) : null}
    </article>
  );
}

/**
 * One stitching issue, read top to bottom: what it is, how far it has come back, the pieces by
 * size, each receipt, and who is on it. Receiving is the one button; correcting lives in the ⋯ menu
 * (the same actions as the list's row menu). The dialogs themselves are passed in as children.
 */
export function IssueSheet({
  issueId,
  onOpenChange,
  onAction,
  children,
}: {
  issueId: string | null;
  onOpenChange: (open: boolean) => void;
  onAction: (action: IssueAction) => void;
  children?: React.ReactNode;
}) {
  const season = useSeason();
  const can = useIssueAbilities();
  const query = useIssue(issueId ?? undefined, season?.archive ? season.season?.id : undefined);
  const issue = query.data;
  // A past season is read-only: its records are corrected by a posting in the current one.
  const closed = Boolean(season?.archive);

  const issued = issue ? issue.lines.reduce((sum, line) => sum + line.quantity, 0) : 0;
  const received = issue ? issue.lines.reduce((sum, line) => sum + line.received, 0) : 0;
  const holding = issue ? issue.lines.reduce((sum, line) => sum + line.outstanding, 0) : 0;
  const live = issue?.status === "POSTED";

  // A receipt may pay someone added for it only, who is not among the issue's members.
  const nameOf = (karigarId: string) =>
    issue?.members.find((member) => member.karigarId === karigarId)?.name ??
    issue?.receipts.flatMap((receipt) => receipt.participants).find((person) => person.karigarId === karigarId)
      ?.name ??
    "Karigar";

  return (
    <Sheet open={issueId !== null} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-xl">
        {query.isError ? (
          <ErrorState title="Could not load this issue" error={query.error} onRetry={() => void query.refetch()} />
        ) : !issue ? (
          <div className="grid gap-3 p-6" aria-busy>
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-6 w-56" />
            <Skeleton className="mt-4 h-24" />
            <Skeleton className="h-40" />
          </div>
        ) : (
          <>
            <SheetHeader>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{issueNumber(issue.number)}</span>
                {!live ? (
                  <StatusChip tone="danger">Deleted</StatusChip>
                ) : holding > 0 ? (
                  <StatusChip tone="warning">With team</StatusChip>
                ) : (
                  <StatusChip tone="success">Done</StatusChip>
                )}
                {live && issue.ratePending ? <StatusChip tone="warning">Rate pending</StatusChip> : null}
              </div>
              <SheetTitle>
                {issue.lot.lotNumber} · {issue.lot.articleName}
              </SheetTitle>
              <SheetDescription>
                {issue.operation} by {issue.team.name}
              </SheetDescription>
              {live ? (
                <div className="mt-3 flex items-center gap-2">
                  {can.receive && holding > 0 ? (
                    <Button
                      size="sm"
                      onClick={() => onAction({ kind: "receive", issueId: issue.id, number: issue.number })}
                    >
                      <PackageCheck aria-hidden />
                      Receive pieces
                    </Button>
                  ) : null}
                  <ActionMenu
                    label={`More actions for ${issueNumber(issue.number)}`}
                    items={[
                      {
                        group: "edit",
                        label: "Edit issue",
                        onSelect: () => onAction({ kind: "edit", issueId: issue.id, number: issue.number }),
                        hidden: !can.correct || closed,
                      },
                      {
                        group: "delete",
                        // Made from wastage: the issue goes with its entry, never alone.
                        label: issue.wastage
                          ? `Delete ${issue.wastage.code}`
                          : closed
                            ? "Correct in current season"
                            : "Delete issue",
                        onSelect: () =>
                          onAction(
                            issue.wastage
                              ? { kind: "delete-wastage", entryId: issue.wastage.id, code: issue.wastage.code }
                              : { kind: "delete", issueId: issue.id, number: issue.number },
                          ),
                        hidden: !can.correct || Boolean(issue.wastage && closed),
                      },
                    ]}
                  />
                </div>
              ) : null}
            </SheetHeader>

            <SheetBody className="grid content-start gap-6 text-[13px]">
              {issue.reversal ? (
                <p role="status" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-destructive">
                  Deleted by {issue.reversal.by ?? "someone"} on {formatDate(factoryDay(issue.reversal.at))}
                  {issue.reversal.reason ? `: ${issue.reversal.reason}` : ""}. Its pieces went back to waiting.
                </p>
              ) : null}

              <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
                <Fact icon={UsersRound} label={issue.assigneeKind === "TEAM" ? "Jogadi team" : "Karigar"}>
                  {issue.team.name}
                </Fact>
                <Fact icon={Scissors} label="Work">
                  {issue.operation}
                </Fact>
                <Fact icon={CalendarDays} label="Issued on">
                  {formatDate(issue.date)}
                </Fact>
                {issue.ratePending || issue.rate !== null ? (
                  <Fact icon={Wallet} label="Rate per piece">
                    {issue.rate !== null ? (
                      moneyText(issue.rate)
                    ) : (
                      <span className="text-warning">Pending · set it in Edit issue</span>
                    )}
                  </Fact>
                ) : null}
              </dl>

              <Progress issued={issued} received={received} holding={live ? holding : 0} />

              <Section title="Pieces by size">
                <div className="overflow-hidden rounded-xl border">
                  <table className="w-full">
                    <thead className="bg-muted/40 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2 text-left font-medium">Size</th>
                        <th className="px-4 py-2 text-right font-medium">Issued</th>
                        <th className="px-4 py-2 text-right font-medium">Received</th>
                        <th className="px-4 py-2 text-right font-medium">With team</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y border-t">
                      {issue.lines.map((line) => (
                        <tr key={line.id}>
                          <td className="px-4 py-2 font-medium">{lineLabel(line.colour, line.sizeLabel)}</td>
                          <td className="px-4 py-2 text-right tabular-nums">{line.quantity}</td>
                          <td className="px-4 py-2 text-right tabular-nums">{line.received}</td>
                          <td
                            className={cn(
                              "px-4 py-2 text-right tabular-nums",
                              line.outstanding > 0 ? "font-semibold" : "text-muted-foreground",
                            )}
                          >
                            {line.outstanding}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {issue.lines.length > 1 ? (
                      <tfoot className="border-t bg-muted/30 font-semibold">
                        <tr>
                          <td className="px-4 py-2">Total</td>
                          <td className="px-4 py-2 text-right tabular-nums">{issued}</td>
                          <td className="px-4 py-2 text-right tabular-nums">{received}</td>
                          <td className="px-4 py-2 text-right tabular-nums">{holding}</td>
                        </tr>
                      </tfoot>
                    ) : null}
                  </table>
                </div>
              </Section>

              <Section title="Receipts" count={issue.receipts.length}>
                {issue.receipts.length === 0 ? (
                  <p className="rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground">
                    Nothing received yet.
                    {live && can.receive ? " Use Receive pieces when work comes back." : ""}
                  </p>
                ) : null}
                {issue.receipts.map((receipt) => (
                  <ReceiptCard
                    key={receipt.id}
                    receipt={receipt}
                    issue={issue}
                    nameOf={nameOf}
                    menu={
                      receipt.reversal || !live ? null : (
                        <ActionMenu
                          label={`Actions for ${receiptNumber(receipt.number)}`}
                          items={[
                            {
                              group: "edit",
                              label: "Edit receipt",
                              onSelect: () => onAction({ kind: "edit-receipt", issueId: issue.id, receipt }),
                              hidden: !can.editReceipt || closed,
                            },
                            {
                              group: "delete",
                              label: closed ? "Correct in current season" : "Delete receipt",
                              onSelect: () =>
                                onAction({
                                  kind: "delete-receipt",
                                  issueId: issue.id,
                                  receipt: { id: receipt.id, number: receipt.number },
                                }),
                              hidden: !can.correct,
                            },
                          ]}
                        />
                      )
                    }
                  />
                ))}
              </Section>

              <Section
                title={issue.assigneeKind === "TEAM" ? "Team when issued" : "Who does the work"}
                count={issue.members.length}
              >
                <ul className="flex flex-wrap gap-1.5">
                  {issue.members.map((member) => (
                    <li key={member.karigarId} className="rounded-full border bg-card px-2.5 py-1 text-xs font-medium">
                      {member.name}
                      {member.sharePercent === null ? null : (
                        <span className="font-normal text-muted-foreground"> {member.sharePercent}%</span>
                      )}
                    </li>
                  ))}
                </ul>
                {issue.members.length > 1 && issue.splitMethod === "EQUAL" ? (
                  <p className="text-xs text-muted-foreground">Pay is split equally between them.</p>
                ) : null}
              </Section>

              <Section title="Record">
                <dl className="grid gap-2 rounded-xl border bg-card px-4 py-3">
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Issued by</dt>
                    <dd className="text-right font-medium">{issue.createdBy}</dd>
                  </div>
                  {issue.notes ? (
                    <div className="grid gap-1 border-t pt-2">
                      <dt className="text-muted-foreground">Notes</dt>
                      <dd className="whitespace-pre-line">{issue.notes}</dd>
                    </div>
                  ) : null}
                  {issue.rateChanges && issue.rateChanges.length > 0 ? (
                    <div className="grid gap-1 border-t pt-2">
                      <dt className="text-muted-foreground">Rate history</dt>
                      <dd>
                        <RateHistory changes={issue.rateChanges} />
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </Section>
            </SheetBody>
          </>
        )}
        {children}
      </SheetContent>
    </Sheet>
  );
}
