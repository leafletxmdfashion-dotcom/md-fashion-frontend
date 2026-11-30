import type { ReportData } from "../reports.types";

export type ReportChartMetric = { key: string; label: string; color: string };
export type ReportChartDefinition = {
  reportKey: string;
  title: string;
  description: string;
  labelKey: string;
  metrics: ReportChartMetric[];
  money?: boolean;
};

export const REPORT_CATEGORY_CHARTS: Record<string, ReportChartDefinition> = {
  fabric: {
    reportKey: "fabric-purchases",
    title: "Purchase value by supplier",
    description: "Purchase amounts from the selected period, grouped by supplier.",
    labelKey: "supplier",
    metrics: [{ key: "amount", label: "Purchase amount", color: "var(--viz-1)" }],
    money: true,
  },
  production: {
    reportKey: "lot-production",
    title: "Production progress by lot",
    description: "Cut, good and packed quantities shown side by side. These stages overlap and are not added together.",
    labelKey: "lot",
    metrics: [
      { key: "cut", label: "Cut", color: "var(--viz-1)" },
      { key: "good", label: "Good", color: "var(--viz-2)" },
      { key: "packed", label: "Packed", color: "var(--viz-3)" },
    ],
  },
  stitching: {
    reportKey: "jogadi-work",
    title: "Stitching outcome by team",
    description: "Good, rework and rejected pieces received from each team.",
    labelKey: "holder",
    metrics: [
      { key: "good", label: "Good", color: "var(--viz-2)" },
      { key: "rework", label: "Rework", color: "var(--viz-3)" },
      { key: "reject", label: "Rejected", color: "var(--viz-4)" },
    ],
  },
  workers: {
    reportKey: "worker-earnings",
    title: "Earnings and payments by worker",
    description: "Compare earned and paid amounts for the selected people.",
    labelKey: "person",
    metrics: [
      { key: "earned", label: "Earned", color: "var(--viz-1)" },
      { key: "paid", label: "Paid", color: "var(--viz-2)" },
    ],
    money: true,
  },
  quality: {
    reportKey: "rework-reject",
    title: "Quality issues by reason",
    description: "Rejected or reworked pieces grouped by recorded reason.",
    labelKey: "reason",
    metrics: [{ key: "pieces", label: "Pieces", color: "var(--viz-4)" }],
  },
  finishing: {
    reportKey: "dispatches",
    title: "Dispatched pieces by party",
    description: "Pieces dispatched to each party during the selected period.",
    labelKey: "party",
    metrics: [{ key: "pieces", label: "Pieces", color: "var(--viz-1)" }],
  },
  management: {
    reportKey: "manufacturing-cost",
    title: "Manufacturing cost by lot",
    description: "Cost components by lot, in the system's reporting currency.",
    labelKey: "lot",
    metrics: [
      { key: "fabric", label: "Fabric", color: "var(--viz-1)" },
      { key: "cutting", label: "Cutting", color: "var(--viz-2)" },
      { key: "stitching", label: "Stitching", color: "var(--viz-3)" },
      { key: "packing", label: "Packing", color: "var(--viz-4)" },
      { key: "other", label: "Other", color: "var(--viz-5)" },
    ],
    money: true,
  },
};

export function buildCategoryChartRows(definition: ReportChartDefinition, report: ReportData, search: string) {
  const query = search.trim().toLocaleLowerCase();
  const grouped = new Map<string, Record<string, number | string>>();

  for (const row of report.rows) {
    if (query && !report.columns.some((column) => String(row[column.key] ?? "").toLocaleLowerCase().includes(query))) continue;

    const label = String(row[definition.labelKey] ?? "Unknown").trim() || "Unknown";
    const point = grouped.get(label) ?? { label, ...Object.fromEntries(definition.metrics.map(({ key }) => [key, 0])) };

    for (const { key } of definition.metrics) {
      const value = Number(row[key]);
      if (Number.isFinite(value)) point[key] = Number(point[key]) + value;
    }
    grouped.set(label, point);
  }

  return [...grouped.values()]
    .sort((a, b) => definition.metrics.reduce((sum, metric) => sum + Number(b[metric.key]), 0) - definition.metrics.reduce((sum, metric) => sum + Number(a[metric.key]), 0))
    .slice(0, 8);
}
