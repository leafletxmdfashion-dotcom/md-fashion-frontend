"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { moneyText } from "@/features/production/lib/format";

import { buildCategoryChartRows, REPORT_CATEGORY_CHARTS } from "../lib/report-category-chart";

import type { ReportData } from "../reports.types";

export function ReportCategoryChart({ category, reports, search }: { category: string; reports: (ReportData | undefined)[]; search: string }) {
  const definition = REPORT_CATEGORY_CHARTS[category];
  const report = definition ? reports.find((item) => item?.report.key === definition.reportKey) : undefined;

  if (!definition || !report || !report.rows.length) return null;

  const availableMetrics = definition.metrics.filter((metric) => report.columns.some((column) => column.key === metric.key));
  const data = buildCategoryChartRows({ ...definition, metrics: availableMetrics }, report, search);

  if (!availableMetrics.length || !data.length) return null;

  const formatValue = (value: number) => definition.money ? moneyText(value) : Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const label = `${definition.title}: ${data.map((row) => `${row.label} ${availableMetrics.map((metric) => `${metric.label} ${formatValue(Number(row[metric.key]))}`).join(", ")}`).join("; ")}`;

  const chartHeight = Math.max(260, Math.min(data.length * 42 + 92, 440));

  return (
    <section className="grid min-w-0 gap-4 overflow-hidden rounded-xl border bg-card p-4 shadow-xs sm:p-5" aria-labelledby="category-chart-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="category-chart-title" className="font-heading text-base font-semibold">{definition.title}</h2>
          <p className="mt-1 max-w-2xl text-[13px] leading-5 text-muted-foreground">{definition.description}</p>
        </div>
        <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
          Top {data.length}
        </span>
      </div>
      <div className="min-w-0 rounded-lg bg-muted/20 p-2 sm:p-3" role="img" aria-label={label}>
        <div style={{ height: chartHeight }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" barCategoryGap="28%" barGap={5} margin={{ top: 4, right: 16, bottom: 4, left: 4 }}>
            <CartesianGrid horizontal={false} stroke="var(--viz-grid)" strokeDasharray="3 5" />
            <XAxis type="number" tickFormatter={(value: number) => definition.money ? moneyText(value) : Number(value).toLocaleString("en-IN")} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
            <YAxis type="category" dataKey="label" width={112} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} />
            <Tooltip
              formatter={(value) => formatValue(Number(value ?? 0))}
              cursor={{ fill: "var(--muted)", opacity: 0.45 }}
              contentStyle={{ backgroundColor: "var(--card)", borderColor: "var(--border)", borderRadius: 12, boxShadow: "0 8px 24px rgb(15 23 42 / 0.12)", fontSize: 12 }}
              labelStyle={{ color: "var(--foreground)", fontWeight: 600, marginBottom: 4 }}
              itemStyle={{ color: "var(--muted-foreground)" }}
            />
            {availableMetrics.length > 1 ? <Legend verticalAlign="top" align="left" height={44} iconSize={8} wrapperStyle={{ fontSize: 12, color: "var(--muted-foreground)" }} /> : null}
            {availableMetrics.map((metric) => <Bar key={metric.key} dataKey={metric.key} name={metric.label} fill={metric.color} radius={[0, 5, 5, 0]} maxBarSize={16} />)}
          </BarChart>
        </ResponsiveContainer>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Search filters this chart and the tables below.</p>
    </section>
  );
}
