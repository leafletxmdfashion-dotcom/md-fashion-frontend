"use client";

import {
  AlertTriangle,
  ArrowRightLeft,
  Boxes,
  CircleCheck,
  ClipboardList,
  Coins,
  FileBarChart,
  FolderOpen,
  Info,
  Layers,
  Package,
  Printer,
  RotateCcw,
  Scissors,
  Search,
  Shirt,
  ShoppingCart,
  Wallet,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type ReactNode } from "react";

import { ListPagination } from "@/components/list-pagination";
import { Page } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { COST_LABEL, FLOWS, FlowChart, Kpi } from "@/features/dashboard/components/dashboard-overview";
import { useDashboard } from "@/features/dashboard/dashboard.api";
import { formatDate, todayISO } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { cn } from "@/lib/utils";

import { seasonSlug } from "./season-context";
import { fabricText } from "./season-ui";
import {
  useCuttingMasters,
  useSeasonSummary,
  type Season,
  type SeasonSections,
  type SeasonSummary,
} from "./seasons.api";

// One season on one page, in the order work flows through the factory: an overview like the
// dashboard (for the season's dates), then purchases, the fabric ledger, cutting, stitching,
// rework & rejects, packing, the godown, people's pay, cutting pay, costs, lots and reports.

const n = (value: number) => value.toLocaleString("en-IN", { maximumFractionDigits: 2 });

const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 1000) / 10}%` : "—");

/** "12.5% of received", or nothing when there is nothing to compare with. */
const share = (part: number, whole: number, of: string) => (whole > 0 ? `${pct(part, whole)} ${of}` : undefined);

const sum = <T,>(rows: readonly T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);

/** "120 kg · 40 m": quantities in their own units, never added across them. */
function byUnit<T extends { unit: string }>(rows: readonly T[], value: (row: T) => number): string {
  const units = [...new Set(rows.map((row) => row.unit))];

  if (units.length === 0) return "0";

  return units
    .map(
      (unit) =>
        `${n(
          sum(
            rows.filter((row) => row.unit === unit),
            value,
          ),
        )} ${unit}`,
    )
    .join(" · ");
}

const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

// ---------- building blocks ----------

export function Section({
  id,
  title,
  description,
  icon: Icon,
  action,
  children,
}: {
  id: string;
  title: string;
  description: string;
  icon: typeof Scissors;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="grid min-w-0 scroll-mt-32 gap-4 rounded-lg border bg-card p-4 break-inside-avoid sm:p-5"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-surface-subtle">
            <Icon className="size-4 text-muted-foreground" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 id={`${id}-title`} className="text-[15px] font-semibold">
              {title}
            </h2>
            <p className="text-xs text-muted-foreground">{description}</p>
          </div>
        </div>
        {action ? <div className="print:hidden">{action}</div> : null}
      </header>
      {children}
    </section>
  );
}

function OpenLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button variant="outline" size="sm" render={<Link href={href} />} nativeButton={false}>
      {children}
    </Button>
  );
}

type Tone = "default" | "success" | "warning" | "danger";

const TONE: Record<Tone, string> = {
  default: "",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
};

interface Stat {
  label: string;
  value: string;
  hint?: string;
  tone?: Tone;
}

/** Columns per tile count, so a strip never ends in an empty cell. */
function columnsFor(count: number): string {
  switch (count) {
    case 1:
      return "sm:grid-cols-1";
    case 2:
      return "sm:grid-cols-2";
    case 3:
      return "sm:grid-cols-3";
    case 6:
      return "sm:grid-cols-3 xl:grid-cols-6";
    case 5:
      return "sm:grid-cols-3 lg:grid-cols-5";
    default:
      return "sm:grid-cols-4";
  }
}

/** Key numbers, each on its own card. */
export function Stats({ items }: { items: (Stat | null | false)[] }) {
  const shown = items.filter((item): item is Stat => Boolean(item));

  return (
    <dl className={cn("grid grid-cols-2 gap-3", columnsFor(shown.length))}>
      {shown.map((item) => (
        <div key={item.label} className="grid content-start gap-1 rounded-lg border bg-card px-4 py-3 shadow-xs">
          <dt className="text-xs font-medium text-muted-foreground">{item.label}</dt>
          <dd className={cn("text-lg leading-tight font-semibold tabular-nums", TONE[item.tone ?? "default"])}>
            {item.value}
          </dd>
          {item.hint ? <dd className="text-[11px] text-muted-foreground">{item.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

/** Summary tables show at most 5 rows a page, paged below; the totals row adds up every row. */
const PAGE_SIZE = 5;

interface Column<T> {
  label: string;
  /** Right-aligned, tabular figures. */
  numeric?: boolean;
  cell: (row: T) => ReactNode;
  /** Shown in the totals row. */
  total?: (rows: readonly T[]) => ReactNode;
}

function SummaryTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  empty,
  resetKey = "",
}: {
  caption?: string;
  /** Back to the first page when this changes (a search). */
  resetKey?: string;
  /** Gets the number and money column helpers, typed to the rows. */
  columns: (helpers: { count: typeof count<T>; money: typeof money<T> }) => (Column<T> | null | false)[];
  rows: readonly T[];
  rowKey: (row: T, index: number) => string;
  empty: string;
}) {
  const shown = columns({ count, money }).filter((column): column is Column<T> => Boolean(column));
  const totals = rows.length > 1 && shown.some((column) => column.total);
  const [page, setPage] = useState(1);
  const [lastReset, setLastReset] = useState(resetKey);

  if (lastReset !== resetKey) {
    setLastReset(resetKey);
    setPage(1);
  }

  const paged = rows.length > PAGE_SIZE;
  const visible = paged ? rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : rows;

  return (
    <div className="grid min-w-0 gap-2">
      {caption ? <h3 className="text-[13px] font-medium text-muted-foreground">{caption}</h3> : null}
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader className="bg-surface-subtle">
            <TableRow>
              {shown.map((column) => (
                <TableHead key={column.label} className={cn("text-xs", column.numeric && "text-right")}>
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={shown.length} className="py-6 text-center text-[13px] text-muted-foreground">
                  {empty}
                </TableCell>
              </TableRow>
            ) : (
              visible.map((row, index) => (
                <TableRow key={rowKey(row, index + (page - 1) * PAGE_SIZE)}>
                  {shown.map((column) => (
                    <TableCell
                      key={column.label}
                      className={cn("text-[13px]", column.numeric && "text-right tabular-nums")}
                    >
                      {column.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
          {totals ? (
            <TableFooter>
              <TableRow>
                {shown.map((column, index) => (
                  <TableCell
                    key={column.label}
                    className={cn("text-[13px] font-semibold", column.numeric && "text-right tabular-nums")}
                  >
                    {column.total ? column.total(rows) : index === 0 ? "Total" : null}
                  </TableCell>
                ))}
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </div>
      {paged ? (
        <ListPagination
          page={page}
          pageSize={PAGE_SIZE}
          total={rows.length}
          pageSizes={[PAGE_SIZE]}
          onPageChange={setPage}
          onPageSizeChange={() => undefined}
        />
      ) : null}
    </div>
  );
}

/** A number column that adds up in the totals row. */
function count<T>(label: string, value: (row: T) => number, format: (value: number) => string = n): Column<T> {
  return { label, numeric: true, cell: (row) => format(value(row)), total: (rows) => format(sum(rows, value)) };
}

/** A money column; left out when the user may not see the money. */
function money<T>(label: string, value: (row: T) => number | null, shown: boolean): Column<T> | null {
  return shown
    ? {
        label,
        numeric: true,
        cell: (row) => moneyText(value(row)),
        total: (rows) => moneyText(sum(rows, (row) => value(row) ?? 0)),
      }
    : null;
}

/** A person's balance: owed to them (to pay) as is, owed back by them in amber. */
function Balance({ value }: { value: number }) {
  return (
    <span className={cn(value < 0 && "text-warning")}>
      {moneyText(Math.abs(value))}
      {value < 0 ? <span className="ml-1 text-[11px]">back</span> : null}
    </span>
  );
}

// ---------- overview ----------

/** Pieces from cutting to dispatch, each step against what was cut, and fabric in and out. */
function Journey({ data }: { data: SeasonSummary }) {
  const { figures } = data;

  const steps = [
    { label: "Cut", value: figures.cut, color: "var(--viz-1)" },
    { label: "Stitched Good", value: figures.stitched, color: "var(--viz-2)" },
    { label: "Packed", value: figures.packed, color: "var(--viz-3)" },
    { label: "Dispatched", value: figures.dispatched, color: "var(--viz-4)" },
  ];

  const max = Math.max(1, ...steps.map((step) => step.value));

  return (
    <section aria-labelledby="journey-title" className="grid content-start gap-4 rounded-lg border bg-card p-4 sm:p-5">
      <div>
        <h2 id="journey-title" className="text-[15px] font-semibold">
          Season at a glance
        </h2>
        <p className="text-xs text-muted-foreground">Pieces through each step, against what was cut</p>
      </div>
      <ol className="grid gap-3">
        {steps.map((step, index) => (
          <li key={step.label} className="grid gap-1">
            <span className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="flex items-center gap-2 font-medium">
                <span aria-hidden className="size-2 rounded-full" style={{ background: step.color }} />
                {step.label}
              </span>
              <span className="tabular-nums">
                <span className="font-semibold">{n(step.value)}</span>
                {index > 0 && figures.cut > 0 ? (
                  <span className="ml-1.5 text-xs text-muted-foreground">{pct(step.value, figures.cut)} of cut</span>
                ) : null}
              </span>
            </span>
            <span className="h-2 overflow-hidden rounded-full bg-muted">
              <span
                className="viz-grow block h-full rounded-full"
                style={{ width: `${(step.value / max) * 100}%`, background: step.color }}
              />
            </span>
          </li>
        ))}
      </ol>
      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-md border bg-border text-center">
        {[
          { label: "Fabric bought", value: fabricText(figures, "bought") },
          { label: "Fabric used", value: fabricText(figures, "used") },
          { label: "In store at end", value: fabricText(figures, "left") },
        ].map((item) => (
          <div key={item.label} className="bg-card px-2 py-2">
            <dt className="text-[11px] text-muted-foreground">{item.label}</dt>
            <dd className="text-[13px] leading-5 font-semibold tabular-nums">
              {/* One unit per line, never broken inside "57.6 m". */}
              {item.value.split(" · ").map((part) => (
                <span key={part} className="block whitespace-nowrap">
                  {part}
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Overview({ data, season }: { data: SeasonSummary; season: Season }) {
  // A season starting in the future runs to its start, so from is never after to.
  const to = season.endDate ?? (season.startDate > todayISO() ? season.startDate : todayISO());
  // The dashboard reads at most a year: a longer season shows its last year there.
  const from = season.startDate > shift(to, -365) ? season.startDate : shift(to, -365);
  const dashboard = useDashboard({ from, to });
  const flow = dashboard.data?.flow ?? null;

  return (
    <div id="overview" className="grid scroll-mt-32 gap-4">
      {dashboard.isError ? null : !dashboard.data ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-36" />
          ))}
        </div>
      ) : flow ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {FLOWS.map((key) => (
            <Kpi key={key} data={flow} flow={key} compare={false} />
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {flow && dashboard.data ? <FlowChart data={flow} bucket={dashboard.data.range.bucket} /> : null}
        <Journey data={data} />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Highlights data={data} />
        <HandedOn data={data} season={season} />
      </div>
    </div>
  );
}

interface Highlight {
  label: string;
  /** The headline number, shown large on the right. */
  value: string;
  detail: ReactNode;
  tone: "good" | "watch" | "info";
  /** 0–1: a thin bar under the line, for rates. */
  ratio?: number;
}

const HIGHLIGHT_TONE = {
  good: { icon: CircleCheck, chip: "bg-success-soft text-success", bar: "bg-success", word: "Good" },
  watch: { icon: AlertTriangle, chip: "bg-warning-soft text-warning", bar: "bg-warning", word: "Worth a look" },
  info: { icon: Info, chip: "bg-info-soft text-info", bar: "bg-info", word: "For note" },
} as const;

/** The season in a few plain lines: rates and anything worth a second look, worked out from its figures. */
function Highlights({ data }: { data: SeasonSummary }) {
  const { figures, sections } = data;
  const items: Highlight[] = [];

  if (figures.cut > 0) {
    items.push({
      label: "Packed",
      value: pct(figures.packed, figures.cut),
      detail: `${n(figures.packed)} of ${n(figures.cut)} pieces cut · ${n(figures.dispatched)} dispatched`,
      tone: figures.packed / figures.cut >= 0.8 ? "good" : "info",
      ratio: figures.packed / figures.cut,
    });
  }

  const received = sum(sections.stitching ?? [], (row) => row.received);
  const good = sum(sections.stitching ?? [], (row) => row.good);

  if (received > 0) {
    items.push({
      label: "Came back Good",
      value: pct(good, received),
      detail: `${n(good)} of ${n(received)} stitched pieces received`,
      tone: good / received >= 0.9 ? "good" : "watch",
      ratio: good / received,
    });
  }

  if (sections.quality && sections.quality.received > 0) {
    const lost = sections.quality.rejected + sections.quality.failed;

    if (lost > 0) {
      items.push({
        label: "Rejected",
        value: `${n(lost)} pcs`,
        detail: (
          <>
            {pct(lost, sections.quality.received)} of received
            {sections.quality.reasons[0] ? ` · mostly “${sections.quality.reasons[0].reason}”` : ""}
          </>
        ),
        tone: lost / sections.quality.received > 0.03 ? "watch" : "info",
      });
    }
  }

  if (sections.cutting) {
    const issued = sum(sections.cutting.byItem, (row) => row.issued);
    const wastage = sum(sections.cutting.byItem, (row) => row.wastage);

    if (issued > 0) {
      items.push({
        label: "Cutting wastage",
        value: pct(wastage, issued),
        detail: `${n(wastage)} kg of the fabric issued to cutting`,
        tone: wastage / issued > 0.05 ? "watch" : "good",
      });
    }
  }

  if (sections.costs && figures.packed > 0) {
    const cost = sum(sections.costs, (row) => row.amount);

    if (cost > 0) {
      items.push({
        label: "Cost per packed piece",
        value: moneyText(cost / figures.packed),
        detail: `${moneyText(cost)} booked on lots in all`,
        tone: "info",
      });
    }
  }

  const carriedIn = data.lots.filter((lot) => lot.carriedIn).length;
  const carriesOn = data.lots.filter((lot) => lot.carriesOn).length;

  if (data.lots.length > 0) {
    items.push({
      label: "Lots worked",
      value: n(data.lots.length),
      detail:
        [carriedIn > 0 && `${n(carriedIn)} carried in from before`, carriesOn > 0 && `${n(carriesOn)} still open, carrying on`]
          .filter(Boolean)
          .join(" · ") || "All finished in the season",
      tone: carriesOn > 0 ? "watch" : "good",
    });
  }

  return (
    // xl: as tall as the card beside it (h-0 + min-h-full), the list scrolling inside; stacked, capped.
    <section
      aria-labelledby="highlights-title"
      className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:p-5 xl:col-span-2 xl:h-0 xl:min-h-[max(100%,20rem)]"
    >
      <div>
        <h2 id="highlights-title" className="text-[15px] font-semibold">
          Highlights
        </h2>
        <p className="text-xs text-muted-foreground">The season in a few lines, worked out from its figures</p>
      </div>
      {items.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-muted-foreground">Nothing to point out yet.</p>
      ) : (
        <ul
          // Scrolls with the keyboard too.
          tabIndex={0}
          aria-label="Highlights list"
          // The bottom fades out, so a cut-off row reads as "more below"; the end padding lets the last row clear it.
          className="-mr-2 grid max-h-96 min-h-0 flex-1 content-start gap-2 overflow-y-auto overscroll-contain rounded-md pr-2 pb-6 outline-none [mask-image:linear-gradient(to_bottom,#000_calc(100%-1.5rem),transparent)] [scrollbar-width:thin] focus-visible:ring-3 focus-visible:ring-ring/40 xl:max-h-none"
        >
          {items.map((item) => {
            const tone = HIGHLIGHT_TONE[item.tone];

            return (
              <li
                key={item.label}
                className={cn(
                  "flex items-center gap-3 rounded-md border px-3 py-2.5",
                  item.tone === "watch" ? "border-warning/30 bg-warning-soft/40" : "bg-surface-subtle/50",
                )}
              >
                <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-md", tone.chip)}>
                  <tone.icon className="size-4" aria-hidden />
                </span>
                <div className="grid min-w-0 flex-1 gap-1">
                  <p className="flex flex-wrap items-center gap-x-2 text-[13px] font-medium">
                    {item.label}
                    {item.tone === "watch" ? (
                      <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-medium text-warning">
                        {tone.word}
                      </span>
                    ) : (
                      <span className="sr-only">({tone.word})</span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">{item.detail}</p>
                  {item.ratio !== undefined ? (
                    <span aria-hidden className="mt-0.5 h-1 overflow-hidden rounded-full bg-muted">
                      <span
                        className={cn("block h-full rounded-full", tone.bar)}
                        style={{ width: `${Math.min(100, Math.max(0, item.ratio * 100))}%` }}
                      />
                    </span>
                  ) : null}
                </div>
                <span className="shrink-0 text-right text-base font-semibold tabular-nums">{item.value}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

interface CarryTile {
  label: string;
  /** "964 kg · 142.4 m" shows one unit per line. */
  value: string;
  hint: string;
  icon: typeof Scissors;
  /** The detail tab below that shows where the number comes from. */
  area?: string;
  tone?: "warning";
}

/** What the season hands on (or stands at while open): stock and work, then money, as tiles. */
function HandedOn({ data, season }: { data: SeasonSummary; season: Season }) {
  const { figures, sections } = data;
  const closed = season.status === "CLOSED";
  const when = closed ? "at the end" : "now";
  const stock: CarryTile[] = [
    {
      label: "Fabric in store",
      value: fabricText(figures, "left"),
      hint: `${fabricText(figures, "bought")} bought this season`,
      icon: Layers,
      area: sections.fabric ? "fabric" : undefined,
    },
    {
      label: "Pieces in the godown",
      value: n(figures.godownLeft),
      hint: `${n(figures.packed)} packed · ${n(figures.dispatched)} dispatched`,
      icon: Warehouse,
      area: sections.godown ? "packing" : undefined,
    },
    {
      label: "Lots still open",
      value: n(figures.openLots),
      hint: figures.openLots > 0 ? "Carry on into the next season" : "Every lot finished",
      icon: FolderOpen,
      area: "lots",
      ...(figures.openLots > 0 ? { tone: "warning" as const } : {}),
    },
  ];
  const money: CarryTile[] = [
    ...(figures.payable !== null
      ? [
          {
            label: "Owed to people",
            value: moneyText(figures.payable),
            hint: `Balance ${when}, still to be paid`,
            icon: Wallet,
            area: sections.payments ? "people" : undefined,
          },
        ]
      : []),
    ...(figures.cost !== null
      ? [
          {
            label: "Cost booked on lots",
            value: moneyText(figures.cost),
            hint: figures.packed > 0 ? `About ${moneyText(figures.cost / figures.packed)} per packed piece` : "Fabric and labour",
            icon: Coins,
            area: sections.costs ? "costing" : undefined,
          },
        ]
      : []),
    ...(figures.cuttingPay !== null
      ? [
          {
            label: "Cutting masters' pay",
            value: moneyText(figures.cuttingPay),
            hint: closed ? "Settled when the season ended" : "Settled when the season ends",
            icon: Scissors,
            area: "people",
          },
        ]
      : []),
  ];

  return (
    <section aria-labelledby="handed-title" className="grid content-start gap-4 rounded-lg border bg-card p-4 sm:p-5 xl:col-span-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="handed-title" className="text-[15px] font-semibold">
            {closed ? "Handed on to the next season" : "Standing today"}
          </h2>
          <p className="text-xs text-muted-foreground">
            {closed
              ? `As it stood on ${formatDate(season.endDate!)}, saved when the season ended.`
              : "What carries on into the next season when this one ends."}
          </p>
        </div>
        <StatusChip tone={closed ? "neutral" : "success"}>{closed ? "Saved" : "Live"}</StatusChip>
      </div>
      <CarryGroup title="Stock & work" tiles={stock} />
      {money.length > 0 ? <CarryGroup title="Money" tiles={money} /> : null}
    </section>
  );
}

function CarryGroup({ title, tiles }: { title: string; tiles: CarryTile[] }) {
  return (
    <div className="grid gap-2">
      <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      <ul className="grid gap-3 sm:grid-cols-3">
        {tiles.map((tile) => {
          const body = (
            <>
              <span className="flex items-center justify-between gap-2 text-[13px] font-medium text-muted-foreground">
                {tile.label}
                <tile.icon className="size-4 shrink-0 opacity-70" aria-hidden />
              </span>
              <span
                className={cn(
                  "text-xl leading-7 font-semibold tabular-nums [overflow-wrap:anywhere] @[12rem]:text-2xl @[12rem]:leading-8",
                  tile.tone === "warning" && "text-warning",
                )}
              >
                {tile.value.split(" · ").map((part) => (
                  <span key={part} className="block">
                    {part}
                  </span>
                ))}
              </span>
              <span className="text-xs text-muted-foreground">{tile.hint}</span>
            </>
          );
          // Each tile sizes its number to its own width (container query), so long amounts stay inside.
          const box = "@container grid h-full min-w-0 content-start gap-1 rounded-lg border bg-card p-4";

          return (
            <li key={tile.label} className="grid">
              {tile.area ? (
                <Link
                  href={`?area=${tile.area}#season-detail`}
                  scroll={false}
                  title="Show the details"
                  className={cn(
                    box,
                    "transition-colors outline-none hover:border-ring/40 focus-visible:ring-3 focus-visible:ring-ring/40",
                  )}
                  onClick={() =>
                    document.getElementById("season-detail")?.scrollIntoView({
                      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
                      block: "start",
                    })
                  }
                >
                  {body}
                </Link>
              ) : (
                <div className={box}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------- sections, in the order work flows ----------

type Rows<K extends keyof SeasonSections> = NonNullable<SeasonSections[K]>;

/** Stock and unfinished work handed in by the season before, and how much of it is still left. */
function CarriedIn({ data, season, linkLots }: { data: SeasonSummary; season: Season; linkLots: boolean }) {
  const work = data.sections.carried ?? [];
  const fabric = (data.sections.fabric ?? []).filter((row) => row.opening !== 0);
  const left = season.status === "OPEN" ? "Left now" : "Left at the end";
  const atStart = (row: (typeof work)[number]) => row.notIssued + row.withJogadi + row.inRework + row.toPack;
  const startPieces = sum(work, atStart);
  const leftPieces = sum(work, (row) => row.leftNow);

  return (
    <Section
      id="carried"
      title={data.previous ? `Carried in from ${data.previous.name}` : "Carried in from before this season"}
      description="Stock and unfinished work carried in when this season started, and how much is still left."
      icon={ArrowRightLeft}
      action={data.previous ? <OpenLink href={`/seasons/${data.previous.id}`}>{data.previous.name}</OpenLink> : null}
    >
      <Stats
        items={[
          data.sections.fabric !== null && {
            label: "Fabric carried in",
            value: byUnit(fabric, (row) => row.opening),
            hint: fabric.length > 0 ? `${byUnit(fabric, (row) => row.closing)} ${left.toLowerCase()}` : undefined,
          },
          data.sections.carried !== null && { label: "Lots with work carried in", value: n(work.length) },
          data.sections.carried !== null && { label: "Pieces in work at the start", value: n(startPieces) },
          data.sections.carried !== null && {
            label: `Pieces ${left.toLowerCase()}`,
            value: n(leftPieces),
            hint:
              startPieces > 0
                ? share(startPieces - Math.min(leftPieces, startPieces), startPieces, "moved on")
                : undefined,
            tone: leftPieces > 0 ? "warning" : "success",
          },
        ]}
      />
      {data.sections.carried !== null ? (
        <SummaryTable
          caption="Work in hand, by lot"
          rows={work}
          rowKey={(row) => row.lotId}
          empty="No unfinished work was carried into this season."
          columns={(c) => [
            {
              label: "Lot",
              cell: (row) => (
                <span className="font-medium whitespace-nowrap">
                  {linkLots ? (
                    <Link href={`/costing/${row.lotId}`} className="text-link hover:underline">
                      {row.lot}
                    </Link>
                  ) : (
                    row.lot
                  )}
                  <span className="block text-xs font-normal text-muted-foreground">{row.item}</span>
                </span>
              ),
            },
            c.count("Cut, not issued", (row) => row.notIssued),
            c.count("With Jogadi", (row) => row.withJogadi),
            c.count("In rework", (row) => row.inRework),
            c.count("Good, to pack", (row) => row.toPack),
            {
              ...c.count("At the start", atStart),
              cell: (row) => <span className="font-semibold">{n(atStart(row))}</span>,
            },
            {
              ...c.count(left, (row) => row.leftNow),
              cell: (row) =>
                row.leftNow === 0 ? (
                  <StatusChip tone="success">Done</StatusChip>
                ) : (
                  <span className="font-semibold text-warning">{n(row.leftNow)}</span>
                ),
            },
          ]}
        />
      ) : null}
      {data.sections.fabric !== null ? (
        <SummaryTable
          caption="Fabric stock"
          rows={fabric}
          rowKey={(row) => row.fabric}
          empty="No fabric was in store when this season started."
          columns={() => [
            { label: "Fabric", cell: (row) => <span className="font-medium">{row.fabric}</span> },
            { label: "Carried in", numeric: true, cell: (row) => `${n(row.opening)} ${row.unit}` },
            { label: "Bought since", numeric: true, cell: (row) => `${n(row.bought)} ${row.unit}` },
            {
              label: left,
              numeric: true,
              cell: (row) => <span className="font-semibold">{`${n(row.closing)} ${row.unit}`}</span>,
            },
          ]}
        />
      ) : null}
    </Section>
  );
}

function Purchases({ rows, showMoney, href }: { rows: Rows<"purchases">; showMoney: boolean; href: string }) {
  const pending = sum(rows, (row) => row.pendingBills);

  return (
    <Section
      id="purchases"
      title="Purchases"
      description="Fabric bought in the season, by fabric (reversed purchases left out)"
      icon={ShoppingCart}
      action={<OpenLink href={href}>Purchases</OpenLink>}
    >
      <Stats
        items={[
          { label: "Purchases", value: n(sum(rows, (row) => row.purchases)) },
          { label: "Fabric bought", value: byUnit(rows, (row) => row.quantity) },
          showMoney && { label: "Amount", value: moneyText(sum(rows, (row) => row.amount ?? 0)) },
          { label: "Bills pending", value: n(pending), tone: pending > 0 ? "warning" : "default" },
        ]}
      />
      <SummaryTable
        rows={rows}
        rowKey={(row) => row.fabric}
        empty="No fabric was bought in this season."
        columns={(c) => [
          { label: "Fabric", cell: (row) => <span className="font-medium">{row.fabric}</span> },
          c.count("Purchases", (row) => row.purchases),
          { label: "Suppliers", numeric: true, cell: (row) => (row.suppliers > 0 ? n(row.suppliers) : "—") },
          { label: "Quantity", numeric: true, cell: (row) => `${n(row.quantity)} ${row.unit}` },
          c.money("Amount", (row) => row.amount, showMoney),
          {
            label: "Bills pending",
            numeric: true,
            cell: (row) => (row.pendingBills > 0 ? <StatusChip tone="warning">{n(row.pendingBills)}</StatusChip> : "—"),
            total: (all) => n(sum(all, (row) => row.pendingBills)),
          },
        ]}
      />
    </Section>
  );
}

function FabricLedger({ rows, href }: { rows: Rows<"fabric">; href: string }) {
  const qty = (value: number, unit: string) => `${n(value)} ${unit}`;

  return (
    <Section
      id="ledger"
      title="Fabric ledger"
      description="Each fabric over the season: opening + bought − to cutting ± adjustments = closing"
      icon={Layers}
      action={<OpenLink href={href}>Fabric ledger</OpenLink>}
    >
      <SummaryTable
        rows={rows}
        rowKey={(row) => row.fabric}
        empty="No fabric moved in this season."
        columns={() => [
          { label: "Fabric", cell: (row) => <span className="font-medium">{row.fabric}</span> },
          { label: "Opening", numeric: true, cell: (row) => qty(row.opening, row.unit) },
          { label: "Bought", numeric: true, cell: (row) => qty(row.bought, row.unit) },
          { label: "To cutting (net)", numeric: true, cell: (row) => qty(row.toCutting, row.unit) },
          { label: "Adjustments", numeric: true, cell: (row) => (row.other === 0 ? "—" : qty(row.other, row.unit)) },
          {
            label: "Closing",
            numeric: true,
            cell: (row) => <span className="font-semibold">{qty(row.closing, row.unit)}</span>,
          },
        ]}
      />
    </Section>
  );
}

function Cutting({ data, href }: { data: Rows<"cutting">; href: string }) {
  const issued = sum(data.byItem, (row) => row.issued);
  const wastage = sum(data.byItem, (row) => row.wastage);
  const kg = (value: number) => `${n(value)} kg`;

  return (
    <Section
      id="cutting"
      title="Cutting"
      description="Finalized cuttings dated in the season"
      icon={Scissors}
      action={<OpenLink href={href}>Cutting</OpenLink>}
    >
      <Stats
        items={[
          { label: "Cuttings", value: n(sum(data.byItem, (row) => row.cuttings)) },
          { label: "Pieces cut", value: n(sum(data.byItem, (row) => row.pieces)) },
          { label: "Fabric used", value: kg(sum(data.byItem, (row) => row.used)) },
          {
            label: "Wastage",
            value: kg(wastage),
            hint: share(wastage, issued, "of fabric issued"),
            tone: issued > 0 && wastage / issued > 0.05 ? "warning" : "default",
          },
        ]}
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <SummaryTable
          caption="By item"
          rows={data.byItem}
          rowKey={(row) => row.item}
          empty="Nothing was cut in this season."
          columns={(c) => [
            { label: "Item", cell: (row) => <span className="font-medium">{row.item}</span> },
            c.count("Lots", (row) => row.lots),
            c.count("Used", (row) => row.used, kg),
            { label: "Wastage", numeric: true, cell: (row) => pct(row.wastage, row.issued) },
            c.count("Pieces", (row) => row.pieces),
          ]}
        />
        <SummaryTable
          caption="By cutting master"
          rows={data.byMaster}
          rowKey={(row) => row.master}
          empty="Nothing was cut in this season."
          columns={(c) => [
            { label: "Cutting master", cell: (row) => <span className="font-medium">{row.master}</span> },
            c.count("Cuttings", (row) => row.cuttings),
            c.count("Used", (row) => row.used, kg),
            c.count("Wastage", (row) => row.wastage, kg),
            c.count("Pieces", (row) => row.pieces),
          ]}
        />
      </div>
    </Section>
  );
}

function Stitching({ rows, showPay, href }: { rows: Rows<"stitching">; showPay: boolean; href: string }) {
  const received = sum(rows, (row) => row.received);
  const good = sum(rows, (row) => row.good);

  return (
    <Section
      id="stitching"
      title="Stitching"
      description="Pieces issued to Jogadi teams and what came back, in the season"
      icon={Shirt}
      action={<OpenLink href={href}>Stitching</OpenLink>}
    >
      <Stats
        items={[
          { label: "Issued", value: n(sum(rows, (row) => row.issued)) },
          { label: "Received back", value: n(received) },
          { label: "Good", value: n(good), hint: share(good, received, "of received"), tone: "success" },
          showPay && { label: "Stitching pay", value: moneyText(sum(rows, (row) => row.earned ?? 0)) },
        ]}
      />
      <SummaryTable
        rows={rows}
        rowKey={(row, index) => `${row.holder}-${index}`}
        empty="No stitching in this season."
        columns={(c) => [
          { label: "Team / karigar", cell: (row) => <span className="font-medium">{row.holder}</span> },
          c.count("Issued", (row) => row.issued),
          c.count("Received", (row) => row.received),
          c.count("Good", (row) => row.good),
          c.count("Rework", (row) => row.rework),
          c.count("Reject", (row) => row.reject),
          { label: "Good %", numeric: true, cell: (row) => pct(row.good, row.received) },
          c.money("Earned", (row) => row.earned, showPay),
        ]}
      />
    </Section>
  );
}

function Quality({ data, href }: { data: Rows<"quality">; href: string }) {
  const lost = data.rejected + data.failed;

  return (
    <Section
      id="quality"
      title="Rework & reject"
      description="Pieces sent to rework, what was recovered, and what was lost, with the reasons"
      icon={RotateCcw}
      action={<OpenLink href={href}>Rework</OpenLink>}
    >
      <Stats
        items={[
          {
            label: "Sent to rework",
            value: n(data.sentToRework),
            hint: share(data.sentToRework, data.received, "of received"),
          },
          { label: "Recovered", value: n(data.recovered), tone: "success" },
          { label: "Failed rework", value: n(data.failed), tone: data.failed > 0 ? "danger" : "default" },
          {
            label: "Rejected in all",
            value: n(lost),
            hint: share(lost, data.received, "of received"),
            tone: lost > 0 ? "danger" : "default",
          },
        ]}
      />
      <SummaryTable
        caption="Top reasons for rejects"
        rows={data.reasons}
        rowKey={(row) => `${row.stage}-${row.reason}`}
        empty="No piece was rejected in this season."
        columns={(c) => [
          { label: "Reason", cell: (row) => <span className="font-medium">{row.reason}</span> },
          { label: "Found at", cell: (row) => row.stage },
          c.count("Pieces", (row) => row.pieces),
        ]}
      />
    </Section>
  );
}

function Packing({ rows, showPay, href }: { rows: Rows<"packing">; showPay: boolean; href: string }) {
  const pending = sum(rows, (row) => row.ratePending);

  return (
    <Section
      id="packing"
      title="Packing"
      description="Pieces packed into the godown in the season, by team"
      icon={Package}
      action={<OpenLink href={href}>Packing</OpenLink>}
    >
      <Stats
        items={[
          { label: "Pieces packed", value: n(sum(rows, (row) => row.pieces)) },
          { label: "Entries", value: n(sum(rows, (row) => row.entries)) },
          showPay && { label: "Packing pay", value: moneyText(sum(rows, (row) => row.earned ?? 0)) },
          { label: "Rates pending", value: n(pending), tone: pending > 0 ? "warning" : "default" },
        ]}
      />
      <SummaryTable
        rows={rows}
        rowKey={(row, index) => `${row.team}-${index}`}
        empty="Nothing was packed in this season."
        columns={(c) => [
          { label: "Team / packer", cell: (row) => <span className="font-medium">{row.team}</span> },
          c.count("Lots", (row) => row.lots),
          c.count("Entries", (row) => row.entries),
          c.count("Pieces", (row) => row.pieces),
          c.money("Earned", (row) => row.earned, showPay),
          {
            label: "Rate",
            cell: (row) =>
              row.ratePending > 0 ? <StatusChip tone="warning">{n(row.ratePending)} pending</StatusChip> : "Set",
          },
        ]}
      />
    </Section>
  );
}

function Godown({ rows, href }: { rows: Rows<"godown">; href: string }) {
  return (
    <Section
      id="godown"
      title="Godown"
      description="Finished pieces by item: opening + packed + imported − dispatched ± adjustments = closing"
      icon={Warehouse}
      action={<OpenLink href={href}>Godown</OpenLink>}
    >
      <Stats
        items={[
          { label: "Opening", value: n(sum(rows, (row) => row.opening)) },
          { label: "Packed in", value: n(sum(rows, (row) => row.packed)) },
          { label: "Dispatched", value: n(sum(rows, (row) => row.dispatched)) },
          { label: "Closing", value: n(sum(rows, (row) => row.closing)) },
        ]}
      />
      <SummaryTable
        rows={rows}
        rowKey={(row) => `${row.item}-${row.code}`}
        empty="Nothing moved through the godown in this season."
        columns={(c) => [
          {
            label: "Item",
            cell: (row) => (
              <span className="font-medium">
                {row.item}
                <span className="ml-1.5 text-xs font-normal text-muted-foreground">{row.code}</span>
              </span>
            ),
          },
          c.count("Opening", (row) => row.opening),
          c.count("Packed in", (row) => row.packed),
          c.count("Imported", (row) => row.imported),
          c.count("Dispatched", (row) => row.dispatched),
          c.count("Adjustments", (row) => row.other),
          {
            ...c.count("Closing", (row) => row.closing),
            cell: (row) => <span className="font-semibold">{n(row.closing)}</span>,
          },
        ]}
      />
    </Section>
  );
}

function Payments({ rows, href }: { rows: Rows<"payments">; href: string }) {
  const toPay = sum(rows, (row) => Math.max(0, row.closing));

  return (
    <Section
      id="payments"
      title="Payments"
      description="Everyone's account over the season: opening + earned − paid ± advances & other = closing"
      icon={Wallet}
      action={<OpenLink href={href}>Payments</OpenLink>}
    >
      <Stats
        items={[
          { label: "Earned in season", value: moneyText(sum(rows, (row) => row.earned)) },
          { label: "Paid in season", value: moneyText(sum(rows, (row) => row.paid)) },
          { label: "Advances & other", value: moneyText(sum(rows, (row) => row.other)) },
          { label: "Owed at the end", value: moneyText(toPay), tone: toPay > 0 ? "warning" : "default" },
        ]}
      />
      <SummaryTable
        rows={rows}
        rowKey={(row, index) => `${row.person}-${index}`}
        empty="Nobody earned or was paid in this season."
        columns={(c) => [
          {
            label: "Person",
            cell: (row) => (
              <span className="font-medium">
                {row.person}
                <span className="block text-xs font-normal text-muted-foreground">{row.category}</span>
              </span>
            ),
          },
          { label: "Opening", numeric: true, cell: (row) => <Balance value={row.opening} /> },
          c.money("Earned", (row) => row.earned, true),
          c.money("Paid", (row) => row.paid, true),
          c.money("Advances & other", (row) => row.other, true),
          {
            label: "Closing",
            numeric: true,
            cell: (row) => (
              <span className="font-semibold">
                <Balance value={row.closing} />
              </span>
            ),
          },
        ]}
      />
    </Section>
  );
}

function CuttingPay({ season, href }: { season: Season; href: string }) {
  const masters = useCuttingMasters(season.id);

  return (
    <Section
      id="cutting-pay"
      title="Cutting pay"
      description="Cutting masters' season pay: pieces cut (C), counted once stitched (S), at each item's season rate"
      icon={Scissors}
      action={<OpenLink href={href}>Cutting pay</OpenLink>}
    >
      {masters.isError ? (
        <ErrorState title="Could not load cutting pay" error={masters.error} onRetry={() => void masters.refetch()} />
      ) : !masters.data ? (
        <Skeleton className="h-32" />
      ) : (
        <SummaryTable
          rows={masters.data}
          rowKey={(row) => row.karigar.id}
          empty="No cutting master worked in this season."
          columns={(c) => [
            { label: "Cutting master", cell: (row) => <span className="font-medium">{row.karigar.name}</span> },
            c.count("Cut (C)", (row) => row.totals.cut),
            c.count("Stitched (S)", (row) => row.totals.stitched),
            c.money("Earned", (row) => Number(row.totals.earned), true),
            c.money("Kharcha", (row) => Number(row.totals.kharcha), true),
            c.money("Nikla", (row) => Number(row.totals.net), true),
            {
              label: "Status",
              cell: (row) =>
                row.settled ? (
                  <StatusChip tone="success">Settled</StatusChip>
                ) : row.missingRates.length > 0 ? (
                  <StatusChip tone="warning">Rate missing</StatusChip>
                ) : (
                  <StatusChip tone="info">Running</StatusChip>
                ),
            },
          ]}
        />
      )}
    </Section>
  );
}

function Costing({ rows, packed, href }: { rows: Rows<"costs">; packed: number; href: string }) {
  const total = sum(rows, (row) => row.amount);

  return (
    <Section
      id="costing"
      title="Costing"
      description="Cost booked on lots in the season: fabric and labour"
      icon={Coins}
      action={<OpenLink href={href}>Costing</OpenLink>}
    >
      <Stats
        items={[
          { label: "Total cost booked", value: moneyText(total) },
          { label: "Pieces packed", value: n(packed) },
          {
            label: "Cost per packed piece",
            value: packed > 0 ? moneyText(total / packed) : "—",
            hint: "Rough: cost booked ÷ pieces packed",
          },
          { label: "Kinds of cost", value: n(rows.length) },
        ]}
      />
      {rows.length === 0 ? (
        <p className="py-4 text-center text-[13px] text-muted-foreground">No cost was booked in this season.</p>
      ) : (
        <ul className="grid gap-2.5">
          {rows.map((row) => (
            <li key={row.kind} className="grid gap-1">
              <span className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="font-medium">{COST_LABEL[row.kind] ?? row.kind}</span>
                <span className="tabular-nums">
                  <span className="font-semibold">{moneyText(row.amount)}</span>
                  <span className="ml-1.5 text-xs text-muted-foreground">{pct(row.amount, total)}</span>
                </span>
              </span>
              <span className="h-2 overflow-hidden rounded-full bg-muted">
                <span
                  className="viz-grow block h-full rounded-full"
                  style={{ width: `${total > 0 ? (row.amount / total) * 100 : 0}%`, background: "var(--viz-seq)" }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** Every lot worked in the season, with what was done to it in the season. */
function Lots({ data, linkLots }: { data: SeasonSummary; linkLots: boolean }) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();

  const lots = data.lots.filter(
    (lot) => !term || lot.lotNumber.toLowerCase().includes(term) || lot.item.toLowerCase().includes(term),
  );

  return (
    <Section
      id="lots"
      title="Lots"
      description="Every lot worked in the season: pieces cut, stitched and packed within its dates"
      icon={Boxes}
      action={
        <InputGroup className="w-full sm:w-56">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search lots"
            placeholder="Lot or item"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>
      }
    >
      <SummaryTable
        rows={lots}
        rowKey={(lot) => lot.lotId}
        resetKey={term}
        empty={data.lots.length === 0 ? "No lot was worked this season." : `No lot matches “${search.trim()}”.`}
        columns={(c) => [
          {
            label: "Lot",
            cell: (lot) => (
              <span className="font-medium whitespace-nowrap">
                {linkLots ? (
                  <Link href={`/costing/${lot.lotId}`} className="text-link hover:underline">
                    {lot.lotNumber}
                  </Link>
                ) : (
                  lot.lotNumber
                )}
                <span className="block text-xs font-normal text-muted-foreground">
                  {formatDate(lot.productionDate)}
                </span>
              </span>
            ),
          },
          { label: "Item", cell: (lot) => lot.item },
          c.count("Cut", (lot) => lot.cut),
          c.count("Stitched", (lot) => lot.stitched),
          c.count("Packed", (lot) => lot.packed),
          {
            label: "Across seasons",
            cell: (lot) => (
              <span className="flex flex-wrap gap-1">
                {lot.carriedIn ? <StatusChip tone="info">Carried in</StatusChip> : null}
                {lot.carriesOn ? <StatusChip tone="warning">Carries on</StatusChip> : null}
                {!lot.carriedIn && !lot.carriesOn ? (
                  <span className="text-xs text-muted-foreground">This season only</span>
                ) : null}
              </span>
            ),
          },
        ]}
      />
      {data.lots.some((lot) => lot.carriedIn || lot.carriesOn) ? (
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ArrowRightLeft className="mt-0.5 size-3.5 shrink-0" aria-hidden />A lot can span seasons: work is counted in
          the season it was done, and an open lot simply carries on.
        </p>
      ) : null}
    </Section>
  );
}

type Permission = Parameters<typeof hasPermission>[1];

const REPORTS: { key: string; title: string; permission: Permission }[] = [
  { key: "fabric-purchases", title: "Fabric purchases", permission: "fabric.view" },
  { key: "fabric-consumption", title: "Fabric consumption & wastage", permission: "production.view" },
  { key: "size-cutting", title: "Colour & size-wise cutting", permission: "production.view" },
  { key: "jogadi-work", title: "Jogadi-wise work", permission: "stitching.view" },
  { key: "rework-reject", title: "Rework & reject", permission: "stitching.view" },
  { key: "wastage-items", title: "Items made from wastage", permission: "stitching.view" },
  { key: "dispatches", title: "Dispatches", permission: "godown.view" },
  { key: "vendor-imports", title: "Vendor imports", permission: "godown.view" },
  { key: "worker-earnings", title: "Earnings & balances", permission: "payments.view" },
];

function Reports({ season, allowed }: { season: Season; allowed: (permission: Permission) => boolean }) {
  // A season starting in the future runs to its start, so from is never after to.
  const to = season.endDate ?? (season.startDate > todayISO() ? season.startDate : todayISO());

  return (
    <Section
      id="reports"
      title="Reports"
      description="Line-by-line reports for the season's dates, to check any number above or export it"
      icon={FileBarChart}
    >
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {REPORTS.flatMap((report) =>
          allowed(report.permission)
            ? [
                <li key={report.key}>
                  <Link
                    href={`/reports?report=${report.key}&from=${season.startDate}&to=${to}`}
                    className="flex items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-[13px] font-medium transition-colors hover:bg-muted"
                  >
                    {report.title}
                    <ClipboardList className="size-4 text-muted-foreground" aria-hidden />
                  </Link>
                </li>,
              ]
            : [],
        )}
      </ul>
    </Section>
  );
}

// ---------- page ----------

interface Area {
  id: string;
  label: string;
  on: boolean;
  content: ReactNode;
}

/**
 * The season's detail, one area at a time: a sticky tab strip, the chosen area below. The choice
 * is in the address (?area=), so Back and shared links keep it. Printing shows every area.
 */
function Areas({ areas }: { areas: Area[] }) {
  const url = useUrlFilters(["area"]);
  const shown = areas.filter((area) => area.on);
  const active = shown.find((area) => area.id === url.filters.area) ?? shown[0];

  if (!active) return null;

  return (
    <div id="season-detail" className="grid min-w-0 scroll-mt-20 gap-4">
      <div className="sticky top-14 z-10 -mx-1 bg-background/90 px-1 py-2 backdrop-blur-md md:top-16 print:hidden">
        <Tabs
          value={active.id}
          onValueChange={(value) => url.setFilters({ area: value === shown[0]!.id ? "" : String(value) })}
        >
          <TabsList aria-label="Season detail">
            {shown.map((area) => (
              <TabsTrigger key={area.id} value={area.id}>
                {area.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      {shown.map((area) => (
        <div
          key={area.id}
          role="tabpanel"
          aria-label={area.label}
          className={cn("grid min-w-0 gap-4", area.id !== active.id && "hidden print:grid")}
        >
          {area.content}
        </div>
      ))}
    </div>
  );
}

function SummarySkeleton() {
  return (
    <div className="grid gap-4" aria-busy>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-36" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-96 lg:col-span-2" />
        <Skeleton className="h-96" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}

/** One season at a glance, then area by area in the order work flows through the factory. */
export function SeasonSummaryPage() {
  const { seasonId } = useParams<{ seasonId: string }>();
  const { data: user } = useCurrentUser();
  const summary = useSeasonSummary(seasonId);
  const data = summary.data;
  const season = data?.season;
  const sections = data?.sections;
  const allowed = (permission: Permission) => hasPermission(user, permission);
  const showPay = allowed("payments.view");
  const showCost = allowed("costing.view");
  const showReports = allowed("reports.view");

  // Links into the app open on this season's dates.
  const inSeason = (href: string) =>
    season ? `${href}${href.includes("?") ? "&" : "?"}season=${encodeURIComponent(seasonSlug(season))}` : href;

  const areas: Area[] =
    data && season && sections
      ? [
          {
            id: "fabric",
            label: "Fabric",
            on: Boolean(sections.purchases ?? sections.fabric),
            content: (
              <>
                {sections.purchases ? (
                  <Purchases rows={sections.purchases} showMoney={showCost} href={inSeason("/fabric/purchases")} />
                ) : null}
                {sections.fabric ? <FabricLedger rows={sections.fabric} href={inSeason("/fabric/ledger")} /> : null}
              </>
            ),
          },
          {
            id: "cutting",
            label: "Cutting",
            on: Boolean(sections.cutting),
            content: sections.cutting ? <Cutting data={sections.cutting} href={inSeason("/cutting")} /> : null,
          },
          {
            id: "stitching",
            label: "Stitching & quality",
            on: Boolean(sections.stitching ?? sections.quality),
            content: (
              <>
                {sections.stitching ? (
                  <Stitching rows={sections.stitching} showPay={showPay} href={inSeason("/stitching")} />
                ) : null}
                {sections.quality ? <Quality data={sections.quality} href={inSeason("/rework")} /> : null}
              </>
            ),
          },
          {
            id: "packing",
            label: "Packing & godown",
            on: Boolean(sections.packing ?? sections.godown),
            content: (
              <>
                {sections.packing ? (
                  <Packing rows={sections.packing} showPay={showPay} href={inSeason("/packing")} />
                ) : null}
                {sections.godown ? <Godown rows={sections.godown} href={inSeason("/godown")} /> : null}
              </>
            ),
          },
          {
            id: "people",
            label: "People & pay",
            on: Boolean(sections.payments) || showPay,
            content: (
              <>
                {sections.payments ? (
                  <Payments rows={sections.payments} href={inSeason("/karigar/payments")} />
                ) : null}
                {showPay ? <CuttingPay season={season} href={inSeason("/karigar/cutting-pay")} /> : null}
              </>
            ),
          },
          {
            id: "costing",
            label: "Costing",
            on: Boolean(sections.costs),
            content: sections.costs ? (
              <Costing rows={sections.costs} packed={data.figures.packed} href={inSeason("/costing")} />
            ) : null,
          },
          { id: "lots", label: `Lots · ${n(data.lots.length)}`, on: true, content: <Lots data={data} linkLots={showCost} /> },
          {
            id: "carried",
            label: "Carried in",
            on: Boolean(sections.carried ?? sections.fabric),
            content: <CarriedIn data={data} season={season} linkLots={showCost} />,
          },
        ]
      : [];

  return (
    <RequirePermission permission="seasons.view" title="Season summary">
      <Page
        title={season ? season.name : "Season summary"}
        back={{ href: "/seasons", label: "Seasons" }}
        description={
          season ? (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <StatusChip tone={season.status === "OPEN" ? "success" : "neutral"}>
                {season.status === "OPEN" ? "Open" : "Ended"}
              </StatusChip>
              <span>
                {formatDate(season.startDate)} – {season.endDate ? formatDate(season.endDate) : "today"} ·{" "}
                {n(season.days)} {season.days === 1 ? "day" : "days"}
                {season.closedBy ? ` · ended by ${season.closedBy}` : ""}
              </span>
            </span>
          ) : undefined
        }
        actions={
          season ? (
            <>
              <Button variant="outline" onClick={() => window.print()}>
                <Printer aria-hidden />
                Print
              </Button>
              {season.status === "CLOSED" ? (
                <Button variant="outline" render={<Link href={inSeason("/dashboard")} />} nativeButton={false}>
                  <FolderOpen aria-hidden />
                  Open in app
                </Button>
              ) : null}
            </>
          ) : null
        }
      >
        {summary.isError ? (
          <ErrorState title="Could not load the season" error={summary.error} onRetry={() => void summary.refetch()} />
        ) : !data || !season || !sections ? (
          <SummarySkeleton />
        ) : (
          <div className="grid min-w-0 gap-6">
            {data.lots.length === 0 && data.figures.cut === 0 && data.figures.packed === 0 ? (
              <div className="rounded-lg border border-dashed bg-card">
                <EmptyState
                  icon={Boxes}
                  title={season.startDate > todayISO() ? "This season has not started yet" : "A quiet season so far"}
                  description={
                    season.startDate > todayISO()
                      ? `It starts on ${formatDate(season.startDate)}. Work can be dated from then.`
                      : "Nothing has been cut, stitched or packed in this season's dates yet."
                  }
                />
              </div>
            ) : null}
            <Overview data={data} season={season} />
            <Areas areas={areas} />
            {showReports ? <Reports season={season} allowed={allowed} /> : null}
          </div>
        )}
      </Page>
    </RequirePermission>
  );
}
