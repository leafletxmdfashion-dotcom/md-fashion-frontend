"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { Calendar } from "@/lib/calendar";
import { formatMonth } from "@/lib/dates";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { moneyText } from "@/features/production/lib/format";
import { cn } from "@/lib/utils";

import type { CostGroup, CostGroupKey, CostOverview } from "./costing.api";

/**
 * Three series, one fixed colour each in the validated order (globals.css --viz-*): colour follows
 * the series, never its rank. The seven cost groups fold into these so no hue is ever cycled.
 */
export const SERIES = [
  { key: "fabric", label: "Fabric", color: "var(--viz-1)", groups: ["FABRIC"] },
  { key: "labour", label: "Labour", color: "var(--viz-2)", groups: ["CUTTING", "STITCHING", "PACKING"] },
  { key: "added", label: "Added costs", color: "var(--viz-3)", groups: ["ACCESSORIES", "PROCESSING", "OTHER_DIRECT"] },
] as const satisfies readonly { key: string; label: string; color: string; groups: readonly CostGroupKey[] }[];

type SeriesKey = (typeof SERIES)[number]["key"];

const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });

/**
 * A trend month key ("2026-11" AD, "2083-08" BS: the calendar the server grouped it in) → "Nov" /
 * "Mangsir", with the year on the year's first month and on the first month shown.
 */
function monthLabel(month: string, calendar: Calendar, first = false): string {
  const number = Number(month.slice(5, 7));

  return formatMonth(month, calendar, { year: number === 1 || first });
}

function seriesTotal(groups: Record<CostGroupKey, string>, key: SeriesKey): number {
  const series = SERIES.find((item) => item.key === key)!;

  return series.groups.reduce((sum, group) => sum + Number(groups[group] ?? 0), 0);
}

interface TipProps {
  active?: boolean;
  label?: unknown;
  payload?: readonly { dataKey?: unknown; name?: unknown; value?: unknown; color?: string }[];
}

function MonthTooltip({ active, payload, label, calendar }: TipProps & { calendar: Calendar }) {
  if (!active || !payload?.length) return null;

  const total = payload.reduce((sum, entry) => sum + Number(entry.value ?? 0), 0);

  return (
    <div className="min-w-48 rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1.5 font-medium">{monthLabel(String(label), calendar, true)}</p>
      <ul className="grid gap-1">
        {[...payload].reverse().map((entry) => (
          <li key={String(entry.dataKey)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span aria-hidden className="size-2 rounded-sm" style={{ background: entry.color }} />
              {String(entry.name)}
            </span>
            <span className="font-medium text-foreground tabular-nums">{moneyText(Number(entry.value))}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 flex justify-between gap-4 border-t pt-1.5 font-medium">
        <span>Total</span>
        <span className="tabular-nums">{moneyText(total)}</span>
      </p>
    </div>
  );
}

/** Cost posted per month, stacked by series; series can be hidden; exact figures in a table view. */
export function MonthlyCostChart({ trend, calendar }: { trend: CostOverview["trend"]; calendar: Calendar }) {
  const [hidden, setHidden] = useState<Set<SeriesKey>>(new Set());
  const [view, setView] = useState<"chart" | "table">("chart");
  const rows = trend.map((month) => ({
    month: month.month,
    ...Object.fromEntries(SERIES.map((series) => [series.key, seriesTotal(month.groups, series.key)])),
  })) as ({ month: string } & Record<SeriesKey, number>)[];
  const shown = SERIES.filter((series) => !hidden.has(series.key));
  const empty = trend.every((month) => Number(month.total) === 0);

  const toggle = (key: SeriesKey) =>
    setHidden((now) => {
      const next = new Set(now);

      if (next.has(key)) next.delete(key);
      else next.add(key);

      return next;
    });

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-1.5" aria-label="Series">
          {SERIES.map((series) => (
            <li key={series.key}>
              <button
                type="button"
                aria-pressed={!hidden.has(series.key)}
                onClick={() => toggle(series.key)}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none pointer-coarse:h-9",
                  hidden.has(series.key) && "text-muted-foreground line-through opacity-70",
                )}
              >
                <span aria-hidden className="size-2 rounded-sm" style={{ background: series.color }} />
                {series.label}
              </button>
            </li>
          ))}
        </ul>
        <Tabs value={view} onValueChange={(value) => setView(value as "chart" | "table")} className="gap-0">
          <TabsList aria-label="Show as">
            <TabsTrigger value="chart">Chart</TabsTrigger>
            <TabsTrigger value="table">Table</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {empty ? (
        <p className="grid h-64 place-items-center rounded-lg border border-dashed text-[13px] text-muted-foreground">
          No cost posted in the last 12 months for these lots.
        </p>
      ) : view === "table" ? (
        <div className="max-h-64 overflow-auto rounded-lg border">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Month</th>
                {SERIES.map((series) => (
                  <th key={series.key} className="px-3 py-2 text-right font-medium">
                    {series.label}
                  </th>
                ))}
                <th className="px-3 py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {trend.map((month, index) => (
                <tr key={month.month}>
                  <td className="px-3 py-1.5">{monthLabel(month.month, calendar, index === 0)}</td>
                  {SERIES.map((series) => (
                    <td key={series.key} className="px-3 py-1.5 text-right tabular-nums">
                      {moneyText(seriesTotal(month.groups, series.key))}
                    </td>
                  ))}
                  <td className="px-3 py-1.5 text-right font-medium tabular-nums">{moneyText(month.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className="h-64"
          role="img"
          aria-label="Cost posted per month over the last 12 months, by fabric, labour and added costs"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="24%">
              <CartesianGrid vertical={false} stroke="var(--viz-grid)" />
              <XAxis
                dataKey="month"
                tickFormatter={(month: string, index: number) => monthLabel(month, calendar, index === 0)}
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                minTickGap={12}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                tickLine={false}
                axisLine={false}
                width={52}
                tickFormatter={(value: number) => compact.format(value)}
              />
              <Tooltip
                cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                content={(props) => <MonthTooltip active={props.active} label={props.label} payload={props.payload} calendar={calendar} />}
              />
              {shown.map((series, index) => (
                <Bar
                  key={series.key}
                  dataKey={series.key}
                  name={series.label}
                  stackId="cost"
                  fill={series.color}
                  stroke="var(--card)"
                  strokeWidth={1}
                  radius={index === shown.length - 1 ? [3, 3, 0, 0] : 0}
                  maxBarSize={36}
                  animationDuration={700}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export interface ShareRow {
  key: string;
  label: string;
  /** What the bar is a share of (0–100). */
  share: number;
  /** The figure written beside it, e.g. "Rs 516.00" or "43 pcs". */
  value: string;
}

const percent = (share: number) => (share > 0 && share < 1 ? "<1%" : `${Math.round(share)}%`);

/**
 * Aligned share bars: name, a thin bar, the figure and its share on one line (the bar drops under the
 * name on narrow screens). Every value is written out, so nothing depends on reading the bar alone.
 */
export function ShareBars({
  rows,
  label,
  footer,
}: {
  rows: ShareRow[];
  label: string;
  footer?: { label: string; value: string };
}) {
  return (
    <div className="grid content-start gap-1">
      {/* One grid for every row (subgrid), so bars and figures line up whatever their width. */}
      <ul
        className="grid grid-cols-[minmax(0,1fr)_auto_2.75rem] gap-x-3 sm:grid-cols-[minmax(6rem,9rem)_minmax(0,1fr)_auto_2.75rem]"
        aria-label={label}
      >
        {rows.map((row) => (
          <li
            key={row.key}
            className="col-span-3 grid grid-cols-subgrid items-center gap-y-1.5 py-2 text-[13px] sm:col-span-4"
          >
            <span className="truncate font-medium">{row.label}</span>
            <span
              aria-hidden
              className="col-span-3 row-start-2 h-1.5 overflow-hidden rounded-full bg-muted sm:col-span-1 sm:row-start-1 sm:col-start-2"
            >
              <span
                className="viz-grow block h-full rounded-full"
                style={{
                  width: row.share > 0 ? `max(4px, ${Math.min(100, row.share)}%)` : 0,
                  background: "var(--viz-seq)",
                }}
              />
            </span>
            <span className="text-right tabular-nums">{row.value}</span>
            <span className="text-right text-xs text-muted-foreground tabular-nums">{percent(row.share)}</span>
          </li>
        ))}
      </ul>
      {footer ? (
        <p className="flex items-baseline justify-between gap-3 border-t pt-2.5 text-[13px] font-semibold">
          <span>{footer.label}</span>
          <span className="tabular-nums">{footer.value}</span>
        </p>
      ) : null}
    </div>
  );
}

/** Each cost group's share of the total, largest first, with the total underneath. */
export function CostBreakdown({ groups, total }: { groups: CostGroup[]; total: string }) {
  const sum = Number(total);
  const rows = groups
    .filter((group) => Number(group.amount) !== 0)
    .sort((a, b) => Number(b.amount) - Number(a.amount))
    .map((group) => ({
      key: group.key,
      label: group.label,
      share: sum > 0 ? (Number(group.amount) / sum) * 100 : 0,
      value: moneyText(group.amount),
    }));

  if (rows.length === 0) {
    return <p className="py-6 text-center text-[13px] text-muted-foreground">No cost posted yet.</p>;
  }

  return <ShareBars rows={rows} label="Cost by kind" footer={{ label: "Total", value: moneyText(total) }} />;
}
