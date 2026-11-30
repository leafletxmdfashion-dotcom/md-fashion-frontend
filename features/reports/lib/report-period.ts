import { formatDate, todayISO } from "@/features/fabric/lib/format";

export const REPORT_PERIODS = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
  { value: "season", label: "Season" },
  { value: "custom", label: "Custom" },
] as const;

export type ReportPeriod = (typeof REPORT_PERIODS)[number]["value"];

const DAY = 86_400_000;
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const monthStart = (date: string) => `${date.slice(0, 8)}01`;

export function rangeForPeriod(
  period: ReportPeriod,
  from: string,
  to: string,
  seasonRange: { from: string; to: string } | null,
  today = todayISO(),
): { from: string; to: string } {
  switch (period) {
    case "90":
      return { from: shift(today, -89), to: today };
    case "month":
      return { from: monthStart(today), to: today };
    case "year":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case "season":
      if (seasonRange) {
        const latestStart = shift(seasonRange.to, -365);

        return { from: seasonRange.from > latestStart ? seasonRange.from : latestStart, to: seasonRange.to };
      }
      return { from: shift(today, -29), to: today };
    case "custom":
      return from && to ? { from, to } : { from: shift(today, -29), to: today };
    default:
      return { from: shift(today, -29), to: today };
  }
}

export function shortReportDate(value: string): string {
  return formatDate(value).replace(/\s\d{4}$/, "");
}
