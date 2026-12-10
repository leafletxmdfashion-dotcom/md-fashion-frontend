export interface ReportMeta {
  key: string;
  group: string;
  title: string;
  description: string;
  dated: boolean;
  byLot: boolean;
}

export interface ReportColumn {
  key: string;
  label: string;
  type: "text" | "number" | "money" | "date";
  total?: boolean;
}

export interface ReportData {
  report: ReportMeta;
  columns: ReportColumn[];
  rows: Record<string, string | number | null>[];
  totals: Record<string, number>;
}
