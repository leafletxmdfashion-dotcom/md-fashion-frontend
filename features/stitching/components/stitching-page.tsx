"use client";

import { useSearchParams } from "next/navigation";
import { BadgeIndianRupee, Layers, MapPin, PackageCheck, Plus, Recycle, RotateCcw, Shirt, X } from "lucide-react";
import { useCallback, useState } from "react";

import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { Page } from "@/components/page-header";
import { StatCard, StatCardSkeleton, StatGrid } from "@/components/stat-card";
import { useSeason } from "@/features/seasons/season-context";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { RowMenuItems } from "@/components/row-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { cn } from "@/lib/utils";
import { CarriedChip } from "@/features/seasons/carried-chip";
import { NeedsSeason, useSeasonAction } from "@/features/seasons/season-gate";

import { useIssues, useLotBalance, useRework, useTeams } from "../hooks/use-stitching";
import { issueNumber } from "../lib/format";
import type { IssueListItem } from "../types/stitching.types";
import { IssueActionDialogs, useIssueAbilities, type IssueAction } from "./issue-actions";
import { IssueDialog } from "./issue-dialog";
import { IssueSheet } from "./issue-sheet";
import { WastageDialog } from "./wastage-dialog";
import { WastageEntryDialog, WastageTab } from "./wastage-tab";

const COLUMNS: DataColumn<IssueListItem>[] = [
  {
    id: "date",
    header: "Date",
    className: "hidden sm:table-cell",
    sortable: true,
    filter: { type: "date" },
    season: true,
    carried: true,
    skeleton: { width: "w-20" },
    cell: (issue) => (
      <>
        <span className="block whitespace-nowrap text-muted-foreground">{formatDate(issue.date)}</span>
        <CarriedChip date={issue.date} />
      </>
    ),
  },
  {
    id: "number",
    header: "No.",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-14" },
    cell: (issue) => <span className="font-mono text-xs">{issueNumber(issue.number)}</span>,
  },
  {
    id: "lot",
    header: "Lot",
    sortable: true,
    hideable: false,
    filter: { type: "text", placeholder: "Lot or item contains…" },
    skeleton: { sub: true, width: "w-24" },
    cell: (issue) => (
      <>
        <p className="font-medium">{issue.lot.lotNumber}</p>
        <p className="text-xs text-muted-foreground">{issue.lot.articleName}</p>
        <p className="text-xs text-muted-foreground sm:hidden">
          {issue.team.name} · <span className="font-medium text-foreground">{issue.wip}</span> with team
        </p>
      </>
    ),
  },
  {
    id: "team",
    header: "Jogadi",
    className: "hidden sm:table-cell",
    sortable: true,
    filter: { type: "text", placeholder: "Team contains…" },
    skeleton: { sub: true, width: "w-24" },
    cell: (issue) => (
      <>
        <p>{issue.team.name}</p>
        <p className="text-xs text-muted-foreground">
          {issue.operation}
          {issue.rate !== null ? ` · ${moneyText(issue.rate)}/pc` : ""}
          {issue.ratePending && issue.status === "POSTED" ? (
            <span className="font-medium text-warning"> · rate pending</span>
          ) : null}
        </p>
      </>
    ),
  },
  {
    id: "issued",
    header: "Issued",
    align: "right",
    className: "hidden md:table-cell",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-10" },
    cell: (issue) => <span className="tabular-nums">{issue.issued}</span>,
  },
  {
    // How much of the issue has come back, at a glance.
    id: "progress",
    header: "Received",
    className: "hidden lg:table-cell",
    skeleton: { width: "w-24" },
    cell: (issue) => {
      const share = issue.issued > 0 ? Math.round((issue.received / issue.issued) * 100) : 0;

      return (
        <div className="flex min-w-28 items-center gap-2">
          <div aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full", share >= 100 ? "bg-success" : "bg-info")}
              style={{ width: `${Math.min(share, 100)}%` }}
            />
          </div>
          <span className="w-16 text-right text-xs text-muted-foreground tabular-nums">
            {issue.received}/{issue.issued}
          </span>
        </div>
      );
    },
  },
  {
    id: "wip",
    header: "With team",
    align: "right",
    className: "hidden sm:table-cell",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-10" },
    cell: (issue) => (
      <span className={cn("font-medium tabular-nums", issue.wip === 0 && "text-muted-foreground")}>{issue.wip}</span>
    ),
  },
  {
    id: "status",
    header: "Status",
    className: "hidden sm:table-cell",
    sortable: true,
    filter: {
      type: "enum",
      options: [
        { value: "open", label: "With team" },
        { value: "done", label: "Done" },
        { value: "reversed", label: "Deleted" },
      ],
    },
    skeleton: { width: "w-16" },
    cell: (issue) =>
      issue.status === "REVERSED" ? (
        <StatusChip tone="danger">Deleted</StatusChip>
      ) : issue.wip > 0 ? (
        <StatusChip tone="warning">With team</StatusChip>
      ) : (
        <StatusChip tone="success">Done</StatusChip>
      ),
  },
];

// Where a lot's cut pieces are now, in the order they move: each a slice of the bar.
const FLOW = [
  { key: "unissued", label: "Waiting", hint: "cut, not issued yet", tone: "bg-muted-foreground/40" },
  { key: "wip", label: "With teams", hint: "being stitched", tone: "bg-info" },
  { key: "good", label: "Good", hint: "ready for packing", tone: "bg-success" },
  { key: "rework", label: "Rework", hint: "to be fixed", tone: "bg-warning" },
  { key: "reject", label: "Reject", hint: "written off", tone: "bg-destructive" },
] as const;

const SIZE_COLUMNS = [{ key: "cut", label: "Cut" }, ...FLOW] as const;

const count = (value: number) => value.toLocaleString("en-IN");

// Number columns keep one width, so the figures sit close together however wide the screen is.
const NUMBER_CELL = "w-20 min-w-12 px-1.5 py-2 text-right align-bottom tabular-nums last:pr-4 sm:min-w-18 sm:px-3 sm:last:pr-5";

/** Where a set of pieces is, as slices of one bar, in the order pieces move. */
function FlowBar({ values, className }: { values: Record<(typeof FLOW)[number]["key"], number>; className?: string }) {
  const whole = FLOW.reduce((sum, step) => sum + values[step.key], 0);

  return (
    <div aria-hidden className={cn("flex gap-px overflow-hidden rounded-full bg-muted", className)}>
      {FLOW.map((step) =>
        values[step.key] > 0 ? (
          <div key={step.key} className={step.tone} style={{ width: `${(values[step.key] / whole) * 100}%` }} />
        ) : null,
      )}
    </div>
  );
}

/**
 * The lot the list is filtered to: where every one of its cut pieces is now. One bar, a count for
 * each place a piece can be, and the same by size underneath. The list below shows its issues.
 */
function LotBalancePanel({ lotId, onClear }: { lotId: string; onClear: () => void }) {
  const balance = useLotBalance(lotId);
  const data = balance.data;

  if (!data) return balance.isError ? null : <StatCardSkeleton />;

  const { lot, totals } = data;
  const whole = FLOW.reduce((sum, step) => sum + totals[step.key], 0);
  const share = (value: number) => (whole > 0 ? Math.round((value / whole) * 100) : 0);
  const back = totals.good + totals.rework + totals.reject;

  return (
    <section aria-label={`${lot.lotNumber} balance`} className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-surface-subtle text-muted-foreground">
            <MapPin aria-hidden className="size-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold wrap-break-word">Where {lot.lotNumber}&rsquo;s pieces are</h2>
            <p className="text-xs text-muted-foreground">
              {lot.articleName} · {count(totals.cut)} pieces cut
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={onClear}>
          <X aria-hidden />
          Show all lots
        </Button>
      </div>

      {/* The answer on the left, the same by size on the right; stacked on smaller screens. */}
      <div className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:divide-x">
        <div className="grid content-start gap-4 border-b p-4 sm:p-5 xl:border-b-0">
          <div>
            <p className="text-xs text-muted-foreground">Back from stitching</p>
            <p className="mt-0.5 text-2xl leading-tight font-semibold tabular-nums">
              {count(back)}
              <span className="text-[13px] font-normal text-muted-foreground">
                {" "}
                of {count(totals.cut)} pieces · {share(back)}%
              </span>
            </p>
          </div>
          <FlowBar values={totals} className="h-2.5" />
          <ul className="grid gap-x-6 gap-y-0.5 sm:grid-cols-2 xl:grid-cols-1">
            {FLOW.map((step) => (
              <li key={step.key} className="flex items-baseline gap-2 border-b border-dashed py-1.5 last:border-0">
                <span aria-hidden className={cn("size-2 shrink-0 translate-y-[-1px] rounded-full", step.tone)} />
                <span className="min-w-0 flex-1">
                  <span className="text-[13px] font-medium">{step.label}</span>
                  <span className="text-xs text-muted-foreground"> · {step.hint}</span>
                </span>
                <span
                  className={cn(
                    "text-[13px] font-semibold tabular-nums",
                    totals[step.key] === 0 && "font-normal text-muted-foreground",
                  )}
                >
                  {count(totals[step.key])}
                </span>
                <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">
                  {share(totals[step.key])}%
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="max-h-96 overflow-auto overscroll-contain">
          <table aria-label={`${lot.lotNumber} by size`} className="w-full text-[13px]">
            <thead className="sticky top-0 z-10 bg-surface-subtle text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 text-left font-medium sm:px-5">
                  Size
                </th>
                <th aria-hidden className="hidden w-full md:table-cell" />
                {SIZE_COLUMNS.map((column) => (
                  <th key={column.key} scope="col" className={NUMBER_CELL + " font-medium"}>
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.rows.map((row) => (
                <tr key={row.size}>
                  <th scope="row" className="px-4 py-2 text-left font-medium whitespace-nowrap sm:px-5">
                    {row.size}
                  </th>
                  <td aria-hidden className="hidden w-full px-2 md:table-cell">
                    <FlowBar values={row} className="h-1.5" />
                  </td>
                  {SIZE_COLUMNS.map((column) => (
                    <td
                      key={column.key}
                      className={cn(NUMBER_CELL, row[column.key] === 0 && "text-muted-foreground/70")}
                    >
                      {row[column.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 border-t bg-card font-semibold">
              <tr>
                <th scope="row" className="px-4 py-2 text-left sm:px-5">
                  Total
                </th>
                <td aria-hidden className="hidden md:table-cell" />
                {SIZE_COLUMNS.map((column) => (
                  <td key={column.key} className={NUMBER_CELL}>
                    {totals[column.key]}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </section>
  );
}

// The questions people open this page with, one tap each.
const VIEWS = [
  { value: "all" as const, label: "All" },
  { value: "open" as const, label: "With team" },
  { value: "done" as const, label: "Done" },
  { value: "rate" as const, label: "Rate pending" },
  { value: "reversed" as const, label: "Deleted" },
];

/** Issues to Jogadi teams, with what is with them and what came back. */
function IssuesView({
  issuing,
  onIssuingChange,
  onOpen,
  onAction,
}: {
  issuing: number;
  onIssuingChange: (key: number) => void;
  onOpen: (issueId: string) => void;
  onAction: (action: IssueAction) => void;
}) {
  const { data: user } = useCurrentUser();
  const can = useIssueAbilities();
  const archive = Boolean(useSeason()?.archive);
  const table = useDataTableState(COLUMNS, ["team", "lotId", "ratePending"]);
  const { team, lotId, ...columnParams } = table.params;
  const params = { ...columnParams, teamId: team, lotId };
  const issues = useIssues({ ...params, page: table.page, pageSize: table.pageSize });
  const teams = useTeams({ kind: "JOGADI" });
  const rework = useRework({ page: 1, pageSize: 1 });
  const canIssue = hasPermission(user, "stitching.issue");

  const data = issues.data;
  const ratePendingOnly = table.filters.ratePending === "1";

  const teamItems = [
    { value: "", label: "All teams" },
    ...(teams.data ?? []).map((item) => ({ value: item.id, label: item.name })),
  ];

  const pickedTeam = teams.data?.find((item) => item.id === team);
  // The same request the lot panel makes, so the chip can name the lot.
  const pickedLot = useLotBalance(lotId).data?.lot;
  const status = table.filters.status;
  const view = ratePendingOnly ? "rate" : (VIEWS.find((item) => item.value === status)?.value ?? "all");
  const backShare = data && data.summary.issued > 0 ? Math.round((data.summary.received / data.summary.issued) * 100) : 0;

  return (
    <>
      <div className="grid gap-4">
        {!data ? (
          issues.isError ? null : (
            <StatGrid aria-hidden>
              {Array.from({ length: archive ? 2 : 4 }, (_, index) => (
                <StatCardSkeleton key={index} />
              ))}
            </StatGrid>
          )
        ) : (
          <StatGrid>
            <StatCard
              label={archive ? "With teams at season close" : "With teams"}
              icon={Shirt}
              value={count(data.summary.wip)}
              context={`pieces in ${data.summary.open} open issue${data.summary.open === 1 ? "" : "s"}`}
              onClick={() => table.setFilters({ status: "open", ratePending: "" })}
            />
            <StatCard
              label="Received back"
              icon={PackageCheck}
              value={count(data.summary.received)}
              context={`of ${count(data.summary.issued)} issued · ${backShare}%`}
            />
            {!archive ? (
              <StatCard
                label="Rework pending"
                icon={RotateCcw}
                value={count(rework.data?.pending ?? 0)}
                tone={(rework.data?.pending ?? 0) > 0 ? "warning" : "default"}
                context="pieces to fix"
                href="/rework"
              />
            ) : null}
            {!archive ? (
              <StatCard
                label="Rate pending"
                icon={BadgeIndianRupee}
                value={count(data.summary.ratePending)}
                tone={data.summary.ratePending > 0 ? "warning" : "default"}
                context={data.summary.ratePending === 1 ? "issue not paid yet" : "issues not paid yet"}
                onClick={() => table.setFilters({ ratePending: "1", status: "" })}
              />
            ) : null}
          </StatGrid>
        )}

        {lotId && !archive ? <LotBalancePanel lotId={lotId} onClear={() => table.setFilters({ lotId: "" })} /> : null}

        <DataTable
          id="stitching-issues"
          columns={COLUMNS}
          rows={data?.issues}
          rowId={(issue) => issue.id}
          total={data?.total}
          state={table}
          isFetching={issues.isFetching}
          isPlaceholderData={issues.isPlaceholderData}
          error={issues.error}
          onRetry={() => void issues.refetch()}
          searchLabel="Search stitching issues"
          searchPlaceholder="Search lot, item, team, worker, work, SI-no…"
          isEmpty={Object.keys(table.params).length === 0}
          empty={{
            icon: Layers,
            title: "Nothing issued for stitching yet",
            description: canIssue
              ? "Issue finalized cut pieces to a Jogadi team. Create teams first in Jogadi Teams."
              : "Issues to Jogadi teams appear here.",
          }}
          toolbarStart={
            <>
              <SegmentedControl
                aria-label="Show"
                value={view}
                options={VIEWS}
                onValueChange={(next) =>
                  table.setFilters({
                    status: next === "all" || next === "rate" ? "" : next,
                    ratePending: next === "rate" ? "1" : "",
                  })
                }
              />
            <Select
              items={teamItems}
              value={team ?? ""}
              onValueChange={(value) => table.setFilters({ team: value ?? "" })}
            >
              <SelectTrigger className="w-full sm:w-48" aria-label="Filter by team">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {teamItems.map((item) => (
                  <SelectItem key={item.value || "all"} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            </>
          }
          extraFilters={[
            ...(team
              ? [
                  {
                    label: "Team",
                    value: pickedTeam?.name ?? "Selected team",
                    onClear: () => table.setFilters({ team: "" }),
                  },
                ]
              : []),
            ...(lotId ? [{ label: "Lot", value: pickedLot?.lotNumber ?? "Selected lot", onClear: () => table.setFilters({ lotId: "" }) }] : []),
            ...(ratePendingOnly
              ? [{ label: "Rate", value: "Pending", onClear: () => table.setFilters({ ratePending: "" }) }]
              : []),
          ]}
          exportPath="/stitching/issues/export"
          exportParams={params}
          onRowClick={(issue) => onOpen(issue.id)}
          rowActions={(issue) => {
            const live = issue.status === "POSTED";
            const target = { issueId: issue.id, number: issue.number };

            return (
              <RowMenuItems
                items={[
                  { group: "open", label: `View ${issueNumber(issue.number)}`, onSelect: () => onOpen(issue.id) },
                  {
                    group: "workflow",
                    label: "Receive pieces",
                    icon: PackageCheck,
                    onSelect: () => onAction({ kind: "receive", ...target }),
                    hidden: archive || !live || !can.receive || issue.wip === 0,
                  },
                  {
                    group: "goto",
                    label: `Where ${issue.lot.lotNumber}'s pieces are`,
                    icon: MapPin,
                    onSelect: () => table.setFilters({ lotId: issue.lot.id }),
                    hidden: archive,
                  },
                  {
                    group: "goto",
                    label: `Rework of ${issue.lot.lotNumber}`,
                    icon: Recycle,
                    href: `/rework?q=${encodeURIComponent(issue.lot.lotNumber)}`,
                    hidden: archive,
                  },
                  {
                    group: "edit",
                    label: issue.ratePending ? "Edit issue and set rate" : "Edit issue",
                    onSelect: () => onAction({ kind: "edit", ...target }),
                    hidden: archive || !live || !can.correct,
                  },
                  {
                    group: "delete",
                    label: archive ? "Correct in current season" : "Delete issue",
                    onSelect: () => onAction({ kind: "delete", ...target }),
                    hidden: !live || !can.correct,
                  },
                ]}
              />
            );
          }}
        />
      </div>

      {issuing ? (
        <IssueDialog
          key={issuing}
          defaultLotId={lotId}
          defaultTeamId={team}
          onOpenChange={(open) => (open ? undefined : onIssuingChange(0))}
          onIssued={onOpen}
        />
      ) : null}
    </>
  );
}

const TABS = ["issues", "wastage"] as const;

export function StitchingPage() {
  const { data: user } = useCurrentUser();
  const { filters, resetTo: setFilters } = useUrlFilters(["tab"]);
  const tab = (TABS as readonly string[]).includes(filters.tab ?? "") ? filters.tab! : "issues";
  // /stitching?issue=<id> opens that issue (links from delete previews and other pages).
  const [selected, setSelected] = useState<string | null>(useSearchParams().get("issue"));
  const [issuing, setIssuing] = useState(0);
  const [making, setMaking] = useState(0);
  // /stitching?tab=wastage&entry=<id> opens that entry (links from delete previews).
  const [entry, setEntry] = useState<string | null>(useSearchParams().get("entry"));
  const [action, setAction] = useState<IssueAction | null>(null);
  const closeAction = useCallback(() => setAction(null), []);
  const canIssue = hasPermission(user, "stitching.issue");
  const seasonAction = useSeasonAction();

  return (
    <RequirePermission permission="stitching.view" title="Stitching">
      <Page
        title="Stitching"
        description="Cut pieces handed to Jogadi teams and karigars, and what has come back."
        actions={
          canIssue ? (
            <NeedsSeason>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => seasonAction(() => setMaking(Date.now()))}>
                  <Recycle aria-hidden />
                  Make from wastage
                </Button>
                <Button onClick={() => setIssuing(Date.now())}>
                  <Plus aria-hidden />
                  Issue to Jogadi
                </Button>
              </div>
            </NeedsSeason>
          ) : null
        }
      >
        <div className="grid gap-4">
          <Tabs value={tab} onValueChange={(value) => setFilters({ tab: value === "issues" ? "" : String(value) })}>
            <TabsList>
              <TabsTrigger value="issues">Issues</TabsTrigger>
              <TabsTrigger value="wastage">Made from wastage</TabsTrigger>
            </TabsList>
          </Tabs>

          {tab === "wastage" ? (
            <WastageTab canMake={canIssue} onOpen={setEntry} onOpenIssue={setSelected} onAction={setAction} />
          ) : (
            <IssuesView issuing={issuing} onIssuingChange={setIssuing} onOpen={setSelected} onAction={setAction} />
          )}
        </div>

        {tab === "wastage" && issuing ? (
          <IssueDialog
            key={issuing}
            onOpenChange={(open) => (open ? undefined : setIssuing(0))}
            onIssued={setSelected}
          />
        ) : null}
        {making ? (
          <WastageDialog
            key={making}
            onOpenChange={(open) => (open ? undefined : setMaking(0))}
            onMade={(id) => {
              setFilters({ tab: "wastage" });
              setEntry(id);
            }}
          />
        ) : null}
        {entry ? (
          <WastageEntryDialog
            id={entry}
            onOpenChange={(open) => (open ? undefined : setEntry(null))}
            onOpenIssue={(issueId) => {
              setEntry(null);
              setSelected(issueId);
            }}
            onAction={(next) => {
              setEntry(null);
              setAction(next);
            }}
          />
        ) : null}
        {/* Started from the open sheet, a dialog sits inside it (so the sheet stays put behind it);
            started from a row menu, it stands on its own. */}
        <IssueSheet
          issueId={selected}
          onAction={setAction}
          onOpenChange={(open) => {
            if (open) return;

            setAction(null);
            setSelected(null);
          }}
        >
          {selected ? <IssueActionDialogs action={action} onClose={closeAction} /> : null}
        </IssueSheet>
        {selected ? null : <IssueActionDialogs action={action} onClose={closeAction} />}
      </Page>
    </RequirePermission>
  );
}
