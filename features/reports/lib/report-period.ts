import { addDays } from "@/lib/calendar";
import { formatDate, monthAt, todayISO, yearAt } from "@/lib/dates";

export const REPORT_PERIODS = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
  { value: "season", label: "Season" },
  { value: "custom", label: "Custom" },
] as const;

export type ReportPeriod = (typeof REPORT_PERIODS)[number]["value"];

const shift = addDays;
// Months and years are the user's calendar (BS months start mid-AD-month).
const monthStart = (date: string) => monthAt(date).from;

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
      return { from: yearAt(today).from, to: today };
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
