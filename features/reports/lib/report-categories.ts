import {
  Calculator,
  Layers,
  Package,
  RotateCcw,
  Scissors,
  Shirt,
  Users,
  type LucideIcon,
} from "lucide-react";

import type { ReportColumn, ReportMeta } from "../reports.types";

export interface ReportCategory {
  slug: string;
  name: string;
  description: string;
  icon: LucideIcon;
  reports: ReportMeta[];
  matchCount: number;
}

const CATEGORY_DEFINITIONS: Omit<ReportCategory, "reports" | "matchCount">[] = [
  { slug: "fabric", name: "Fabric", description: "Purchases, current stock and fabric use.", icon: Layers },
  { slug: "production", name: "Production", description: "Cutting, lot progress and wastage.", icon: Scissors },
  { slug: "stitching", name: "Stitching", description: "Work in progress, team output and quality returned.", icon: Shirt },
  { slug: "workers", name: "Workers", description: "Earnings, payments and current balances.", icon: Users },
  { slug: "quality", name: "Quality", description: "Rework, rejects and the reasons behind them.", icon: RotateCcw },
  { slug: "finishing", name: "Finishing", description: "Packing, finished goods, dispatches and imports.", icon: Package },
  { slug: "management", name: "Management", description: "Manufacturing costs, production loss and reconciliation checks.", icon: Calculator },
];

const includes = (value: string, query: string) => value.toLocaleLowerCase().includes(query);

export function groupReports(reports: ReportMeta[], search = ""): ReportCategory[] {
  const query = search.trim().toLocaleLowerCase();

  return CATEGORY_DEFINITIONS.flatMap((category) => {
    const available = reports.filter((report) => report.group === category.name);

    if (available.length === 0) return [];

    const categoryMatches = !query || includes(category.name, query);
    const matchCount = categoryMatches
      ? available.length
      : available.filter((report) => includes(`${report.title} ${report.description}`, query)).length;

    return matchCount > 0 ? [{ ...category, reports: available, matchCount }] : [];
  });
}

export function filterReportRows(
  rows: ReportDataRow[],
  columns: ReportColumn[],
  search: string,
): ReportDataRow[] {
  const query = search.trim().toLocaleLowerCase();

  if (!query) return rows;

  return rows.filter((row) => columns.some((column) => String(row[column.key] ?? "").toLocaleLowerCase().includes(query)));
}

export type ReportDataRow = Record<string, string | number | null>;

export function totalsForRows(columns: ReportColumn[], rows: ReportDataRow[]): Record<string, number> {
  return Object.fromEntries(
    columns.filter((column) => column.total).map((column) => {
      const total = rows.reduce((sum, row) => {
        const value = Number(row[column.key]);
        return sum + (Number.isFinite(value) ? value : 0);
      }, 0);

      return [column.key, Math.round(total * 1000) / 1000];
    }),
  );
}

export function reportCategoryHref(slug: string, filters: Record<string, string> = {}): string {
  const params = new URLSearchParams({ category: slug });

  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }

  return `/reports?${params.toString()}`;
}

export function reportCategoryBySlug(reports: ReportMeta[], slug: string): ReportCategory | undefined {
  return groupReports(reports).find((category) => category.slug === slug);
}

