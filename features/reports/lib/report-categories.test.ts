import { describe, expect, it } from "vitest";

import type { ReportColumn, ReportMeta } from "../reports.types";
import { buildCategoryChartRows, REPORT_CATEGORY_CHARTS } from "./report-category-chart";
import { filterReportRows, groupReports, totalsForRows } from "./report-categories";

const report = (group: string, key: string, title: string): ReportMeta => ({
  key,
  group,
  title,
  description: `${title} records`,
  dated: true,
  byLot: false,
});

describe("report categories", () => {
  it("groups available reports in the product's category order", () => {
    const groups = groupReports([
      report("Quality", "rework-reject", "Rework & reject"),
      report("Fabric", "fabric-stock", "Fabric stock"),
      report("Fabric", "fabric-purchases", "Fabric purchases"),
    ]);

    expect(groups.map(({ slug, reports }) => [slug, reports.map(({ key }) => key)])).toEqual([
      ["fabric", ["fabric-stock", "fabric-purchases"]],
      ["quality", ["rework-reject"]],
    ]);
  });

  it("searches both category names and report names without exposing unavailable reports", () => {
    const groups = groupReports([
      report("Fabric", "fabric-stock", "Fabric stock"),
      report("Fabric", "fabric-purchases", "Fabric purchases"),
      report("Production", "lot-production", "Lot-wise production"),
    ], "purchase");

    expect(groups.map(({ slug, reports, matchCount }) => [slug, reports.map(({ key }) => key), matchCount])).toEqual([
      ["fabric", ["fabric-stock", "fabric-purchases"], 1],
    ]);
  });
});

describe("report table search totals", () => {
  const columns: ReportColumn[] = [
    { key: "fabric", label: "Fabric", type: "text" },
    { key: "quantity", label: "Quantity", type: "number", total: true },
    { key: "amount", label: "Amount", type: "money", total: true },
    { key: "rate", label: "Rate", type: "money" },
    { key: "wastagePct", label: "Wastage %", type: "number" },
  ];
  const rows = [
    { fabric: "Cotton Jersey", quantity: 4, amount: 8.25, rate: 2.06, wastagePct: 2.5 },
    { fabric: "Polyester Interlock", quantity: 3, amount: 9, rate: 3, wastagePct: 4 },
  ];

  it("filters rows by visible report columns and recalculates only declared totals", () => {
    const matches = filterReportRows(rows, columns, "cotton");

    expect(matches).toHaveLength(1);
    expect(totalsForRows(columns, matches)).toEqual({ quantity: 4, amount: 8.25 });
  });

  it("does not add percentage or rate columns to totals", () => {
    expect(totalsForRows(columns, rows)).toEqual({ quantity: 7, amount: 17.25 });
  });
});

describe("category chart calculations", () => {
  it("groups duplicate labels and sums only the configured metrics", () => {
    const data = {
      report: report("Quality", "rework-reject", "Rework & reject"),
      columns: [
        { key: "reason", label: "Reason", type: "text" as const },
        { key: "pieces", label: "Pieces", type: "number" as const, total: true },
        { key: "rejectPct", label: "Reject %", type: "number" as const },
      ],
      rows: [
        { reason: "Seam", pieces: 3, rejectPct: 10 },
        { reason: "Seam", pieces: 2, rejectPct: 15 },
        { reason: "Button", pieces: 1, rejectPct: 2 },
      ],
      totals: { pieces: 6 },
    };

    expect(buildCategoryChartRows(REPORT_CATEGORY_CHARTS.quality!, data, "")).toEqual([
      { label: "Seam", pieces: 5 },
      { label: "Button", pieces: 1 },
    ]);
    expect(buildCategoryChartRows(REPORT_CATEGORY_CHARTS.quality!, data, "button")).toEqual([
      { label: "Button", pieces: 1 },
    ]);
  });
});
import { rangeForPeriod } from "./report-period";

describe("report period ranges", () => {
  it("uses inclusive day windows for recent, custom and season ranges", () => {
    expect(rangeForPeriod("90", "", "", null, "2026-11-29")).toEqual({ from: "2026-09-01", to: "2026-11-29" });
    expect(rangeForPeriod("custom", "2026-02-01", "2026-02-15", null, "2026-11-29")).toEqual({ from: "2026-02-01", to: "2026-02-15" });
    expect(rangeForPeriod("season", "", "", { from: "2024-01-01", to: "2026-11-29" }, "2026-11-29")).toEqual({ from: "2025-11-29", to: "2026-11-29" });
  });
});
