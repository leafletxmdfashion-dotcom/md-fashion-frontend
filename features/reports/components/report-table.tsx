import { StatusChip, type StatusTone } from "@/components/status-chip";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";
import { cn } from "@/lib/utils";

import type { ReportColumn, ReportData } from "../reports.types";

const isNumeric = (column: ReportColumn) => column.type === "number" || column.type === "money";
const WRAPS = new Set(["reason", "change", "record", "description", "check", "details"]);
const STATUS_TONE: [RegExp, StatusTone][] = [
  [/out of stock|reject|revers|cancel|mismatch/i, "danger"],
  [/low|pending/i, "warning"],
  [/active|progress/i, "info"],
  [/^ok$|approv|complete|done|^balanced$/i, "success"],
];

const statusTone = (value: string): StatusTone => STATUS_TONE.find(([pattern]) => pattern.test(value))?.[1] ?? "neutral";

function cell(column: ReportColumn, value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return "—";
  if (column.type === "money") return moneyText(value);
  if (column.type === "number") return Number(value).toLocaleString("en-IN", { maximumFractionDigits: 3 });
  if (column.type === "date") return formatDate(String(value));
  return String(value);
}

export function ReportTable({ data, totalLabel = "Total" }: { data: ReportData; totalLabel?: string }) {
  const hasTotals = data.columns.some((column) => column.total);

  return (
    <div className="max-w-full overflow-x-auto rounded-lg border">
      <Table className="min-w-max text-[13px] print:text-[11px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {data.columns.map((column) => (
              <TableHead key={column.key} scope="col" className={cn("sticky top-0 z-10 bg-surface-subtle text-[11px] tracking-wider uppercase", isNumeric(column) && "text-right")}>
                {column.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.rows.map((row, index) => (
            <TableRow key={index}>
              {data.columns.map((column) => {
                const value = row[column.key];

                return (
                  <TableCell key={column.key} className={cn(isNumeric(column) && "text-right tabular-nums", WRAPS.has(column.key) && "max-w-80 min-w-48 whitespace-normal")}>
                    {column.key === "status" && value ? <StatusChip tone={statusTone(String(value))}>{String(value)}</StatusChip> : cell(column, value)}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
        {hasTotals ? (
          <TableFooter>
            <TableRow className="font-semibold hover:bg-transparent">
              {data.columns.map((column, index) => (
                <TableCell key={column.key} className={cn(isNumeric(column) && "text-right tabular-nums")}>
                  {index === 0 ? totalLabel : column.total ? cell(column, data.totals[column.key] ?? 0) : ""}
                </TableCell>
              ))}
            </TableRow>
          </TableFooter>
        ) : null}
      </Table>
    </div>
  );
}

export { cell as formatReportCell };
