"use client";

import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ClipboardList,
  FileClock,
  Minus,
  Package,
  PackagePlus,
  RefreshCw,
  Scissors,
  Shirt,
  Truck,
  Wallet,
  Warehouse,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { monthAt, yearAt } from "@/lib/dates";
import { formatShortDate } from "@/lib/dates";
import { Page } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusChip } from "@/components/status-chip";
import { DateField } from "@/components/ui/date-field";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { InwardFormDialog } from "@/features/fabric/components/inward-form-dialog";
import { formatDate, formatQty, todayISO } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";
import { useSeason } from "@/features/seasons/season-context";
import { NeedsSeason } from "@/features/seasons/season-gate";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { cn } from "@/lib/utils";

import { useDashboard, type Dashboard, type Flow, type Ranked } from "../dashboard.api";

/** One fixed colour per flow, in the validated order (globals.css --viz-*): colour follows the flow. */
const FLOW: Record<Flow, { label: string; color: string; icon: typeof Scissors; href: string; verb: string }> = {
  cut: { label: "Cut", color: "var(--viz-1)", icon: Scissors, href: "/cutting", verb: "pieces cut" },
  good: { label: "Stitched Good", color: "var(--viz-2)", icon: Shirt, href: "/stitching", verb: "Good from stitching" },
  packed: { label: "Packed", color: "var(--viz-3)", icon: Package, href: "/packing", verb: "pieces packed" },
  dispatched: {
    label: "Dispatched",
    color: "var(--viz-4)",
    icon: Truck,
    href: "/godown?tab=dispatches",
    verb: "pieces sent out",
  },
};

export const FLOWS = Object.keys(FLOW) as Flow[];

const n = (value: number) => value.toLocaleString("en-IN");

function greeting(hour: number) {
  if (hour < 12) return "Good morning";

  if (hour < 18) return "Good afternoon";

  return "Good evening";
}

// ---------- period filter ----------

const PRESETS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
  { value: "season", label: "Season" },
  { value: "custom", label: "Custom" },
] as const;

type Preset = (typeof PRESETS)[number]["value"];

const shift = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

function rangeOf(
  preset: Preset,
  from: string,
  to: string,
  season: { from: string; to: string } | null,
): { from: string; to: string } {
  const today = todayISO();

  switch (preset) {
    case "season":
      // The dashboard reads at most a year: a longer season shows its last year.
      return season
        ? { from: season.from > shift(season.to, -365) ? season.from : shift(season.to, -365), to: season.to }
        : { from: shift(today, -29), to: today };
    case "7":
      return { from: shift(today, -6), to: today };
    case "90":
      return { from: shift(today, -89), to: today };
    case "month":
      // This month and year in the user's calendar (a BS month starts mid-AD-month).
      return { from: monthAt(today).from, to: today };
    case "year":
      return { from: yearAt(today).from, to: today };
    case "custom":
      return from && to && from <= to ? { from, to } : { from: shift(today, -29), to: today };
    default:
      return { from: shift(today, -29), to: today };
  }
}

/** "7 Dec" / "21 Mangsir": a day on the charts, in the user's calendar. */
const dayLabel = (date: string) => formatShortDate(date);

// ---------- small building blocks ----------

export function Card({
  title,
  description,
  action,
  children,
  className,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-lg border bg-card", className)} aria-label={title}>
      <header className="flex flex-wrap items-start justify-between gap-2 px-4 pt-4 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </header>
      <div className="flex-1 px-4 pt-3 pb-4 sm:px-5">{children}</div>
    </section>
  );
}

export function CardLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Button variant="outline" size="xs" render={<Link href={href} />} nativeButton={false}>
      {children}
      <ArrowRight aria-hidden />
    </Button>
  );
}

/** Change against the period before, as an arrow, a percentage and words. */
export function Delta({ now, before }: { now: number; before: number }) {
  if (before === 0 && now === 0) return <span className="text-xs text-muted-foreground">No change</span>;

  if (before === 0) return <span className="text-xs text-muted-foreground">New this period</span>;

  const change = Math.round(((now - before) / before) * 100);
  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs font-medium tabular-nums",
        change > 0 ? "text-success" : change < 0 ? "text-destructive" : "text-muted-foreground",
      )}
      title={`${n(before)} in the period before`}
    >
      <Icon className="size-3.5" aria-hidden />
      {change > 0 ? "+" : ""}
      {change}%<span className="sr-only"> against the period before</span>
    </span>
  );
}

/** A tiny trend line under a KPI: the flow's own colour, no axes. */
function Sparkline({ data, flow }: { data: { date: string; value: number }[]; flow: Flow }) {
  return (
    <div className="h-10" aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={`spark-${flow}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={FLOW[flow].color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={FLOW[flow].color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="value"
            stroke={FLOW[flow].color}
            strokeWidth={1.75}
            fill={`url(#spark-${flow})`}
            animationDuration={700}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** `compare` off (a season's own summary): no change against a period before it. */
export function Kpi({ data, flow, compare = true }: { data: NonNullable<Dashboard["flow"]>; flow: Flow; compare?: boolean }) {
  const { label, icon: Icon, href, verb } = FLOW[flow];

  return (
    <Link
      href={href}
      className="group grid gap-1 rounded-lg border bg-card p-4 transition-colors outline-none hover:border-ring/40 focus-visible:ring-3 focus-visible:ring-ring/40"
    >
      <span className="flex items-center justify-between gap-2 text-[13px] font-medium text-muted-foreground">
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-2 rounded-full" style={{ background: FLOW[flow].color }} />
          {label}
        </span>
        <Icon className="size-4 opacity-70" aria-hidden />
      </span>
      <span className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{n(data.totals[flow])}</span>
        {compare ? <Delta now={data.totals[flow]} before={data.previous[flow]} /> : null}
      </span>
      <span className="text-xs text-muted-foreground">{verb}</span>
      <Sparkline data={data.series.map((point) => ({ date: point.date, value: point[flow] }))} flow={flow} />
    </Link>
  );
}

interface TipProps {
  active?: boolean;
  label?: unknown;
  payload?: readonly { dataKey?: unknown; name?: unknown; value?: unknown; color?: string }[];
  bucket: string;
}

function FlowTooltip({ active, payload, label, bucket }: TipProps) {
  if (!active || !payload?.length) return null;

  return (
    <div className="min-w-44 rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1.5 font-medium">
        {bucket === "week" ? `Week of ${dayLabel(String(label))}` : dayLabel(String(label))}
      </p>
      <ul className="grid gap-1">
        {payload.map((entry) => (
          <li key={String(entry.dataKey)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span aria-hidden className="size-2 rounded-full" style={{ background: entry.color }} />
              {String(entry.name)}
            </span>
            <span className="font-medium text-foreground tabular-nums">{n(Number(entry.value))}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Pieces moved per day or week: one line per flow, crosshair tooltip, table view for exact numbers. */
export function FlowChart({
  data,
  bucket,
  visibleFlows = FLOWS,
  className = "lg:col-span-2",
}: {
  data: NonNullable<Dashboard["flow"]>;
  bucket: "day" | "week";
  visibleFlows?: Flow[];
  /** Its share of a 3-column row: two thirds beside a side card by default. */
  className?: string;
}) {
  const [hidden, setHidden] = useState<Set<Flow>>(new Set());
  const [view, setView] = useState<"chart" | "table">("chart");
  const shown = visibleFlows.filter((flow) => !hidden.has(flow));
  const empty = visibleFlows.every((flow) => data.totals[flow] === 0);

  const toggle = (flow: Flow) =>
    setHidden((now) => {
      const next = new Set(now);

      if (next.has(flow)) next.delete(flow);
      else next.add(flow);

      return next;
    });

  return (
    <Card
      title="Production flow"
      description={`Pieces per ${bucket}. Click a name to hide or show it.`}
      className={className}
      action={
        <SegmentedControl
          aria-label="Show as"
          value={view}
          onValueChange={setView}
          options={[
            { value: "chart", label: "Chart" },
            { value: "table", label: "Table" },
          ]}
        />
      }
    >
      <ul className="mb-3 flex flex-wrap gap-2" aria-label="Flows">
        {visibleFlows.map((flow) => (
          <li key={flow}>
            <button
              type="button"
              aria-pressed={!hidden.has(flow)}
              onClick={() => toggle(flow)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-opacity hover:bg-muted",
                hidden.has(flow) && "opacity-45",
              )}
            >
              <span aria-hidden className="size-2 rounded-full" style={{ background: FLOW[flow].color }} />
              {FLOW[flow].label}
              <span className="font-semibold tabular-nums">{n(data.totals[flow])}</span>
            </button>
          </li>
        ))}
      </ul>

      {empty ? (
        <EmptyState
          icon={ClipboardList}
          title="Nothing moved in this period"
          description="Pick a longer period, or post cutting, stitching or packing."
        />
      ) : view === "table" ? (
        <div className="max-h-80 overflow-auto rounded-md border">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-surface-subtle text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">{bucket === "week" ? "Week of" : "Day"}</th>
                {visibleFlows.map((flow) => (
                  <th key={flow} className="px-3 py-2 text-right font-medium">
                    {FLOW[flow].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {[...data.series].reverse().map((point) => (
                <tr key={point.date}>
                  <td className="px-3 py-1.5">{dayLabel(point.date)}</td>
                  {visibleFlows.map((flow) => (
                    <td key={flow} className="px-3 py-1.5 text-right tabular-nums">
                      {n(point[flow])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-72" role="img" aria-label="Pieces cut, stitched Good, packed and dispatched over time">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.series} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <defs>
                {visibleFlows.map((flow) => (
                  <linearGradient key={flow} id={`flow-${flow}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={FLOW[flow].color} stopOpacity={0.16} />
                    <stop offset="100%" stopColor={FLOW[flow].color} stopOpacity={0} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
              <XAxis
                dataKey="date"
                tickFormatter={dayLabel}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                tickLine={false}
                axisLine={false}
                minTickGap={24}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
                width={48}
                tickFormatter={(value: number) => n(value)}
              />
              <Tooltip
                cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
                content={(props) => (
                  <FlowTooltip active={props.active} label={props.label} payload={props.payload} bucket={bucket} />
                )}
              />
              {shown.map((flow) => (
                <Area
                  key={flow}
                  type="monotone"
                  dataKey={flow}
                  name={FLOW[flow].label}
                  stroke={FLOW[flow].color}
                  strokeWidth={2}
                  fill={`url(#flow-${flow})`}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
                  animationDuration={800}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

/** Horizontal bars for a ranked list; widths animate in, name and value always visible. */
function Bars({ rows, href, empty }: { rows: Ranked[]; href: (row: Ranked) => string; empty: string }) {
  const max = Math.max(1, ...rows.map((row) => row.pieces));

  if (rows.length === 0) return <p className="py-6 text-center text-[13px] text-muted-foreground">{empty}</p>;

  return (
    <ul className="grid gap-2.5">
      {rows.map((row) => (
        <li key={row.id}>
          <Link
            href={href(row)}
            className="group grid gap-1 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <span className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="truncate font-medium group-hover:underline">{row.name}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">{n(row.pieces)} pcs</span>
            </span>
            <span className="h-2 overflow-hidden rounded-full bg-muted">
              <span
                className="viz-grow block h-full rounded-full"
                style={{ width: `${(row.pieces / max) * 100}%`, background: "var(--viz-seq)" }}
              />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Where every piece is right now, stage by stage, each a link to the page that moves it. */
function Pipeline({ data }: { data: NonNullable<Dashboard["pipeline"]> }) {
  const stages = [
    { label: "Cut, waiting to issue", value: data.toIssue, href: "/stitching" },
    { label: "With Jogadi teams", value: data.withTeams, href: "/stitching" },
    { label: "In rework", value: data.inRework, href: "/rework" },
    { label: "Good, waiting to pack", value: data.toPack, href: "/packing" },
    { label: "In the godown", value: data.inGodown, href: "/godown" },
  ];
  const max = Math.max(1, ...stages.map((stage) => stage.value));

  return (
    <Card title="Where pieces are now" description="Live, across every lot">
      <ol className="grid gap-3">
        {stages.map((stage, index) => (
          <li key={stage.label}>
            <Link
              href={stage.href}
              className="group grid gap-1 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              <span className="flex items-center justify-between gap-3 text-[13px]">
                <span className="flex items-center gap-2">
                  <span className="flex size-5 items-center justify-center rounded-full border text-[10px] font-semibold text-muted-foreground">
                    {index + 1}
                  </span>
                  <span className="font-medium group-hover:underline">{stage.label}</span>
                </span>
                <span className="font-semibold tabular-nums">{n(stage.value)}</span>
              </span>
              <span className="ml-7 h-2 overflow-hidden rounded-full bg-muted">
                <span
                  className="viz-grow block h-full rounded-full"
                  style={{ width: `${(stage.value / max) * 100}%`, background: "var(--viz-seq)" }}
                />
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
        <Warehouse className="size-3.5" aria-hidden />
        Open a stage to move its pieces on.
      </p>
    </Card>
  );
}

/** Rs 1.2k, Rs 35k, Rs 1.5L: short axis ticks; tooltips keep the exact amount. */
function compactMoney(value: number): string {
  if (value >= 100_000) return `Rs ${Math.round(value / 10_000) / 10}L`;

  if (value >= 1_000) return `Rs ${Math.round(value / 100) / 10}k`;

  return `Rs ${value}`;
}

export const COST_LABEL: Record<string, string> = {
  FABRIC_CONSUMED: "Fabric used",
  FABRIC_WASTAGE: "Fabric wasted",
  CUTTING_LABOUR: "Cutting",
  STITCHING_LABOUR: "Stitching",
  PACKING_LABOUR: "Packing",
};

/** Cost booked on lots by kind: this period in the series colour, the period before in neutral gray. */
export function Costs({ rows }: { rows: NonNullable<Dashboard["costs"]> }) {
  const data = rows.map((row) => ({
    kind: COST_LABEL[row.kind] ?? row.kind,
    now: Number(row.amount),
    before: Number(row.previous),
  }));
  const total = data.reduce((sum, row) => sum + row.now, 0);
  const totalBefore = data.reduce((sum, row) => sum + row.before, 0);

  return (
    <Card
      title="Production cost"
      description="Booked on lots: fabric and labour"
      action={
        <div className="text-right">
          <p className="text-lg font-semibold tabular-nums">{moneyText(total)}</p>
          <Delta now={total} before={totalBefore} />
        </div>
      }
    >
      <div className="mb-2 flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-sm" style={{ background: "var(--viz-seq)" }} />
          This period
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-sm bg-muted-foreground/40" />
          Period before
        </span>
      </div>
      <div className="h-60" role="img" aria-label="Production cost by kind, this period and the period before">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 8, bottom: 0, left: 0 }} barGap={2}>
            <CartesianGrid horizontal={false} stroke="var(--viz-grid)" />
            <XAxis
              type="number"
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={compactMoney}
            />
            <YAxis
              type="category"
              dataKey="kind"
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
              width={92}
            />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.5 }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
                    <p className="mb-1 font-medium">{label}</p>
                    <p className="tabular-nums">This period: {moneyText(Number(payload[0]?.value))}</p>
                    <p className="text-muted-foreground tabular-nums">
                      Period before: {moneyText(Number(payload[1]?.value))}
                    </p>
                  </div>
                ) : null
              }
            />
            <Bar dataKey="now" name="This period" fill="var(--viz-seq)" radius={[0, 3, 3, 0]} animationDuration={700} />
            <Bar
              dataKey="before"
              name="Period before"
              fill="var(--muted-foreground)"
              fillOpacity={0.35}
              radius={[0, 3, 3, 0]}
              animationDuration={700}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

type Alert = { label: string; value: string; href: string; tone: "info" | "warning" | "danger" };

function Attention({ data }: { data: Dashboard }) {
  const items: Alert[] = [];
  const add = (alert: Alert | false | null | undefined) => {
    if (alert) items.push(alert);
  };

  add(
    data.pipeline !== null &&
      data.pipeline.toIssue > 0 && {
        label: "Cut pieces waiting to be issued",
        value: n(data.pipeline.toIssue),
        href: "/stitching",
        tone: "info",
      },
  );
  add(
    data.pipeline !== null &&
      data.pipeline.inRework > 0 && {
        label: "Pieces in rework",
        value: n(data.pipeline.inRework),
        href: "/rework",
        tone: "warning",
      },
  );
  add(
    data.rejects !== null &&
      data.rejects.rejected > 0 && {
        label: "Rejected in this period",
        value: n(data.rejects.rejected),
        href: "/rework?tab=rejects",
        tone: "danger",
      },
  );
  add(
    data.pipeline !== null &&
      data.pipeline.toPack > 0 && {
        label: "Good pieces waiting to pack",
        value: n(data.pipeline.toPack),
        href: "/packing",
        tone: "warning",
      },
  );

  const waiting = data.waiting;

  add(
    waiting?.stitchingRates != null &&
      waiting.stitchingRates.issues > 0 && {
        label: `${waiting.stitchingRates.issues} stitching ${waiting.stitchingRates.issues === 1 ? "issue needs" : "issues need"} a rate`,
        value: `${n(waiting.stitchingRates.pieces)} pcs unpaid`,
        href: "/stitching?ratePending=1",
        tone: "warning",
      },
  );
  add(
    waiting?.packingRates != null &&
      waiting.packingRates.entries > 0 && {
        label: `${waiting.packingRates.entries} packing ${waiting.packingRates.entries === 1 ? "entry needs" : "entries need"} a rate`,
        value: `${n(waiting.packingRates.pieces)} pcs unpaid`,
        href: "/packing?tab=entries&ratePending=1",
        tone: "warning",
      },
  );
  add(
    waiting?.fabricBills != null &&
      waiting.fabricBills.purchases > 0 && {
        label: `Fabric waiting for ${waiting.fabricBills.purchases === 1 ? "its bill" : `${waiting.fabricBills.purchases} bills`}`,
        value: waiting.fabricBills.oldest ? `since ${formatDate(waiting.fabricBills.oldest)}` : "",
        href: "/fabric/purchases?billStatus=PENDING",
        tone: "warning",
      },
  );

  for (const fabric of data.fabric?.lowStock ?? []) {
    add({
      label: `${fabric.name} is ${fabric.balance <= 0 ? "out of stock" : "low"}`,
      value: formatQty(fabric.balance, fabric.unit as "KG" | "METER"),
      href: `/fabric/ledger?fabric=${fabric.id}`,
      tone: fabric.balance <= 0 ? "danger" : "warning",
    });
  }

  add(
    data.payments !== null &&
      data.payments.peopleToPay > 0 && {
        label: `${data.payments.peopleToPay} ${data.payments.peopleToPay === 1 ? "person is" : "people are"} owed pay`,
        value: moneyText(data.payments.payable),
        href: "/karigar/payments?balance=owed",
        tone: "info",
      },
  );

  return (
    <Card title="Needs attention" description="Open work and alerts">
      {items.length === 0 ? (
        <EmptyState icon={CheckCircle2} title="All clear" description="Nothing is waiting on anyone right now." />
      ) : (
        <ul className="-mx-2 grid">
          {items.map((item) => (
            <li key={item.label}>
              <Link
                href={item.href}
                className="flex items-center justify-between gap-3 rounded-md px-2 py-2 text-[13px] transition-colors hover:bg-muted"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <AlertTriangle
                    className={cn(
                      "size-4 shrink-0",
                      item.tone === "danger"
                        ? "text-destructive"
                        : item.tone === "warning"
                          ? "text-warning"
                          : "text-info",
                    )}
                    aria-hidden
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{item.value}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function relative(at: string): string {
  const minutes = Math.round((Date.now() - new Date(at).getTime()) / 60_000);

  if (minutes < 1) return "just now";

  if (minutes < 60) return `${minutes} min ago`;

  const hours = Math.round(minutes / 60);

  return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

function Activity({ rows }: { rows: NonNullable<Dashboard["recent"]> }) {
  return (
    <Card
      title="Recent activity"
      description="From the audit log"
      action={<CardLink href="/audit-log">Audit log</CardLink>}
    >
      {rows.length === 0 ? (
        <EmptyState icon={FileClock} title="No activity yet" />
      ) : (
        <ul className="grid gap-2.5">
          {/* ponytail: newest 6 keep the card level with its row; the audit log has the rest. */}
          {rows.slice(0, 6).map((row) => (
            <li key={row.id} className="flex items-start justify-between gap-3 text-[13px]">
              <Link href={`/audit-log?range=all&event=${row.id}`} className="min-w-0 hover:underline">
                <span className="flex items-center gap-1.5 font-medium">
                  {row.label}
                  {row.outcome === "failure" ? <StatusChip tone="danger">Failed</StatusChip> : null}
                  {row.severity === "critical" ? <StatusChip tone="danger">Critical</StatusChip> : null}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {row.actor ?? "Not signed in"}
                  {row.reason ? ` · ${row.reason}` : ""}
                </span>
              </Link>
              <span className="shrink-0 text-xs text-muted-foreground">{relative(row.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function MoneyCard({ data, seasonClose = false }: { data: Dashboard; seasonClose?: boolean }) {
  const rows: { label: string; value: string; href: string }[] = [];

  if (data.payments) {
    rows.push(
      { label: "To pay people", value: moneyText(data.payments.payable), href: "/karigar/payments?balance=owed" },
      { label: "To receive back", value: moneyText(data.payments.receivable), href: "/karigar/payments?balance=owing" },
      { label: "Paid in this period", value: moneyText(data.payments.paidInRange), href: "/karigar/payments" },
    );
  }

  if (data.fabric) {
    rows.push({
      label: `Fabric bought · ${data.fabric.purchases} ${data.fabric.purchases === 1 ? "purchase" : "purchases"}`,
      value: data.fabric.purchasedAmount ? moneyText(data.fabric.purchasedAmount) : n(data.fabric.purchases),
      href: "/fabric/purchases",
    });
  }

  if (rows.length === 0) return null;

  return (
    <Card title="Money and fabric" description={seasonClose ? "Balances at season close, movement in this period" : "Balances today, movement in this period"}>
      <dl className="-mx-2 grid">
        {rows.map((row) => (
          <Link
            key={row.label}
            href={row.href}
            className="flex items-center justify-between gap-3 rounded-md px-2 py-2 text-[13px] transition-colors hover:bg-muted"
          >
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="font-semibold tabular-nums">{row.value}</dd>
          </Link>
        ))}
      </dl>
    </Card>
  );
}

interface RankTab {
  value: string;
  label: string;
  rows: Ranked[];
  href: (row: Ranked) => string;
  empty: string;
}

function Ranking({ title, description, tabs }: { title: string; description: string; tabs: RankTab[] }) {
  const [tab, setTab] = useState(tabs[0]?.value ?? "");
  const current = tabs.find((item) => item.value === tab) ?? tabs[0];

  if (!current) return null;

  return (
    <Card
      title={title}
      description={description}
      action={
        tabs.length > 1 ? (
          <SegmentedControl
            aria-label={`${title}: show`}
            value={current.value}
            onValueChange={setTab}
            options={tabs.map((item) => ({ value: item.value, label: item.label }))}
          />
        ) : null
      }
    >
      <Bars key={current.value} rows={current.rows} href={current.href} empty={current.empty} />
    </Card>
  );
}

function QuickActions({ onPurchase }: { onPurchase: () => void }) {
  const { data: user } = useCurrentUser();
  const links = [
    hasPermission(user, "production.manage") ? { label: "Start cutting", icon: Scissors, href: "/cutting/new" } : null,
    hasPermission(user, "stitching.issue") ? { label: "Issue to Jogadi", icon: Shirt, href: "/stitching" } : null,
    hasPermission(user, "packing.manage") ? { label: "Pack pieces", icon: Package, href: "/packing" } : null,
    hasPermission(user, "godown.manage") ? { label: "Dispatch", icon: Truck, href: "/godown" } : null,
    hasPermission(user, "payments.manage")
      ? { label: "Record payment", icon: Wallet, href: "/karigar/payments" }
      : null,
  ].filter((item) => item !== null);

  // Every quick action adds work: with no season open, each asks for one first.
  return (
    <NeedsSeason>
      <nav aria-label="Quick actions" className="flex flex-wrap gap-2">
        {links.map(({ label, icon: Icon, href }) => (
          <Button key={label} variant="outline" size="sm" render={<Link href={href} />} nativeButton={false}>
            <Icon aria-hidden />
            {label}
          </Button>
        ))}
        {hasPermission(user, "fabric.inward") ? (
          <Button size="sm" onClick={onPurchase}>
            <PackagePlus aria-hidden />
            Add purchase
          </Button>
        ) : null}
      </nav>
    </NeedsSeason>
  );
}

/** Widens the last card to fill its row: 2 columns from md, 3 from xl. */
function lastSpan(count: number) {
  return cn(
    count % 2 === 1 && "md:col-span-2",
    count % 3 === 0 && count % 2 === 1 && "xl:col-span-1",
    count % 3 === 1 && "xl:col-span-3",
    count % 3 === 2 && "xl:col-span-2",
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-4" aria-busy>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-36" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-96 lg:col-span-2" />
        <Skeleton className="h-96" />
      </div>
    </div>
  );
}

export function DashboardOverview() {
  const { data: user } = useCurrentUser();
  const { filters, setFilters } = useUrlFilters(["period", "from", "to"]);
  const [purchasing, setPurchasing] = useState(0);
  const season = useSeason();
  // A past season opens on its own dates; otherwise the last 30 days.
  const fallback: Preset = season?.archive ? "season" : "30";
  const presets = PRESETS.filter((item) => item.value !== "season" || season?.range);
  const preset = (presets.some((item) => item.value === filters.period) ? filters.period : fallback) as Preset;
  const range = rangeOf(preset, filters.from, filters.to, season?.range ?? null);
  const archived = Boolean(season?.archive && preset === "season");
  const dashboard = useDashboard({ ...range, ...(preset === "season" && season?.season ? { seasonId: season.season.id } : {}) });
  const data = dashboard.data;

  if (!user) return null;

  const teamTabs: RankTab[] = [];

  if (data?.teams?.jogadi) {
    teamTabs.push({
      value: "jogadi",
      label: "Jogadi",
      rows: data.teams.jogadi,
      href: (row) => `/stitching?team=${row.id}`,
      empty: "No stitched pieces received in this period.",
    });
  }

  if (data?.teams?.packing) {
    teamTabs.push({
      value: "packing",
      label: "Packing",
      rows: data.teams.packing,
      href: (row) => `/packing?tab=entries&teamId=${row.id}`,
      empty: "Nothing packed in this period.",
    });
  }

  // Beside the flow chart: live queues today; for an ended season, its closing balances instead.
  const money = data && (data.payments || data.fabric) ? <MoneyCard data={data} seasonClose={archived} /> : null;
  const side = !data ? null : archived ? money : data.pipeline ? <Pipeline data={data.pipeline} /> : null;
  const cards = !data
    ? []
    : [
        { key: "attention", node: !archived ? <Attention data={data} /> : null },
        {
          key: "items",
          node: data.items ? (
            <Ranking
              title="Items"
              description="By item / design, every lot together"
              tabs={[
                {
                  value: "packed",
                  label: "Packed",
                  rows: data.items.packed,
                  href: (row) => `/godown/${row.id}`,
                  empty: "Nothing packed in this period.",
                },
                ...(!archived
                  ? [
                      {
                        value: "stock",
                        label: "In godown",
                        rows: data.items.inStock,
                        href: (row) => `/godown/${row.id}`,
                        empty: "The godown is empty.",
                      } satisfies RankTab,
                    ]
                  : []),
              ]}
            />
          ) : null,
        },
        {
          key: "teams",
          node:
            teamTabs.length > 0 ? (
              <Ranking title="Team output" description="Good pieces stitched and pieces packed" tabs={teamTabs} />
            ) : null,
        },
        { key: "costs", node: data.costs ? <Costs rows={data.costs} /> : null },
        // Shown beside the chart when it is the side card.
        { key: "money", node: side === money ? null : money },
        { key: "recent", node: data.recent && !archived ? <Activity rows={data.recent} /> : null },
      ].filter((card) => card.node !== null);

  return (
    <Page
      title="Dashboard"
      description={`${greeting(new Date().getHours())}, ${user.name.split(" ")[0]}. Here is how the factory is doing.`}
      actions={<QuickActions onPurchase={() => setPurchasing((count) => count + 1)} />}
    >
      <div className="grid grid-cols-1 gap-4">
        {archived ? (
          <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            Showing this season’s activity and closing balances. Current factory queues, alerts and stock rankings are available in the current season.
          </p>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <SegmentedControl
            aria-label="Period"
            value={preset}
            onValueChange={(value) =>
              setFilters(
                value === "custom"
                  ? { period: value, from: range.from, to: range.to }
                  : { period: value === fallback ? "" : value, from: "", to: "" },
              )
            }
            options={presets}
          />
          {preset === "custom" ? (
            <span className="flex items-center gap-1.5">
              <DateField
                aria-label="From"
                className="h-9 w-38 bg-card"
                value={range.from}
                max={range.to}
                onChange={(value) => setFilters({ from: value })}
              />
              <span className="text-muted-foreground">–</span>
              <DateField
                aria-label="To"
                className="h-9 w-38 bg-card"
                value={range.to}
                min={range.from}
                max={todayISO()}
                onChange={(value) => setFilters({ to: value })}
              />
            </span>
          ) : null}
          <p className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            {dashboard.isFetching ? <RefreshCw className="size-3.5 animate-spin" aria-hidden /> : null}
            {dayLabel(range.from)} – {dayLabel(range.to)}
            {data ? ` · compared with the ${data.range.days} days before` : ""}
          </p>
        </div>

        {dashboard.isError ? (
          <ErrorState
            title="Could not load the dashboard"
            error={dashboard.error}
            onRetry={() => void dashboard.refetch()}
          />
        ) : !data ? (
          <DashboardSkeleton />
        ) : (
          <div className={cn("grid grid-cols-1 gap-4 transition-opacity", dashboard.isPlaceholderData && "opacity-60")}>
            {data.flow ? (
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {FLOWS.map((flow) => (
                  <Kpi key={flow} data={data.flow!} flow={flow} />
                ))}
              </div>
            ) : null}

            {data.flow || side ? (
              <div className="grid gap-4 lg:grid-cols-3">
                {data.flow ? (
                  <FlowChart
                    data={data.flow}
                    bucket={data.range.bucket}
                    className={side ? "lg:col-span-2" : "lg:col-span-3"}
                  />
                ) : null}
                {side ? <div className={cn("grid min-w-0", !data.flow && "lg:col-span-3")}>{side}</div> : null}
              </div>
            ) : null}

            {/* The rest in an even grid: each row's cards share one height, and the last card
                widens to close its row, so no column is left with a hole under it. */}
            {cards.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {cards.map((card, index) => (
                  <div
                    key={card.key}
                    className={cn("grid min-w-0", index === cards.length - 1 && lastSpan(cards.length))}
                  >
                    {card.node}
                  </div>
                ))}
              </div>
            ) : null}

            {!data.flow && !data.fabric && !data.payments ? (
              <div className="rounded-lg border bg-card">
                <EmptyState
                  icon={Boxes}
                  title="Your dashboard is quiet"
                  description="Your role does not cover production, fabric or payments. Use the menu to reach your pages."
                />
              </div>
            ) : null}
          </div>
        )}
      </div>

      {purchasing > 0 ? (
        <InwardFormDialog
          key={purchasing}
          open
          onOpenChange={(open) => {
            if (!open) setPurchasing(0);
          }}
        />
      ) : null}
    </Page>
  );
}
