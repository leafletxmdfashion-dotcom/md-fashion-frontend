"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

// Mirrors md_backend/src/modules/costing. Everything here is money: costing.view only.

export type ManualCostKind = "ACCESSORIES" | "PROCESSING" | "OTHER_DIRECT";

export const MANUAL_COST_KINDS: { value: ManualCostKind; label: string; hint: string }[] = [
  { value: "ACCESSORIES", label: "Accessories", hint: "Zips, buttons, labels, thread, packaging" },
  { value: "PROCESSING", label: "Printing / washing", hint: "Printing, embroidery, washing, dyeing" },
  { value: "OTHER_DIRECT", label: "Other direct", hint: "Any other cost of making this lot" },
];

export type LotStatus = "DRAFT" | "ACTIVE" | "COMPLETED" | "CANCELLED";

export type CostGroupKey =
  | "FABRIC"
  | "CUTTING"
  | "STITCHING"
  | "PACKING"
  | "ACCESSORIES"
  | "PROCESSING"
  | "OTHER_DIRECT";

export interface CostGroup {
  key: CostGroupKey;
  label: string;
  amount: string;
}

export interface LotCostSummary {
  id: string;
  lotNumber: string;
  article: { code: string; name: string };
  /** Null for a lot made from wastage. */
  fabricName: string | null;
  source: "CUTTING" | "WASTAGE";
  productionDate: string;
  status: LotStatus;
  total: string;
  groups: CostGroup[];
  /** Fabric, labour (cutting + stitching + packing) and costs added by hand. */
  split: { fabric: string; labour: string; other: string };
  pieces: { cut: number; good: number; packed: number };
  /** Null while nothing is packed. */
  perPiece: string | null;
  /** True once the lot is completed; until then the figure is provisional. */
  final: boolean;
}

export interface CostLine {
  id: string;
  kind: string;
  group: CostGroupKey | null;
  label: string;
  date: string;
  description: string;
  reference: string | null;
  amount: string;
  source: "AUTO" | "MANUAL";
  reversal: boolean;
  reversed: boolean;
  removable: boolean;
  createdBy: string;
  createdAt: string;
}

/** Whether the lot can be completed: blockers stop it, warnings only inform. */
export interface Completion {
  canComplete: boolean;
  blockers: string[];
  warnings: string[];
}

export interface CostSheet {
  lot: LotCostSummary;
  lines: CostLine[];
  completion: Completion;
}

export interface CostLotPage {
  lots: LotCostSummary[];
  total: number;
  totalCost: string;
}

/** Stats and charts for the lots matching the list's filters. */
export interface CostOverview {
  lots: number;
  completed: number;
  provisional: number;
  unpacked: number;
  totalCost: string;
  pieces: { cut: number; good: number; packed: number };
  avgPerPiece: string | null;
  groups: CostGroup[];
  statuses: Record<LotStatus, number>;
  trend: { month: string; groups: Record<CostGroupKey, string>; total: string }[];
  /** The calendar the trend months are in: the user's, as the server grouped them. */
  calendar: "AD" | "BS";
}

const keys = {
  lots: (filters: object) => ["costing", "lots", filters] as const,
  overview: (filters: object) => ["costing", "overview", filters] as const,
  sheet: (id: string) => ["costing", "sheet", id] as const,
};

type Params = Record<string, string | number | undefined>;

const clean = (params: Params) =>
  Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== ""));

export const useCostLots = (params: Params) =>
  useQuery({
    queryKey: keys.lots(params),
    queryFn: ({ signal }) =>
      unwrap(api.get<ApiSuccess<CostLotPage>>("/costing/lots", { params: clean(params), signal })),
    placeholderData: keepPreviousData,
  });

export const useCostOverview = (params: Params) =>
  useQuery({
    queryKey: keys.overview(params),
    queryFn: ({ signal }) =>
      unwrap(api.get<ApiSuccess<CostOverview>>("/costing/overview", { params: clean(params), signal })),
    placeholderData: keepPreviousData,
  });

export const useCostSheet = (id: string | undefined, seasonId?: string) =>
  useQuery({
    queryKey: seasonId ? [...keys.sheet(id ?? ""), seasonId] : keys.sheet(id ?? ""),
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<CostSheet>>(`/costing/lots/${id}`, { signal, params: seasonId ? { seasonId } : undefined })),
    enabled: Boolean(id),
  });

/** Saves the returned sheet, then refreshes costing and everything that shows lot status or value. */
function useCostingMutation<T>(mutationFn: (input: T) => Promise<CostSheet>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: (sheet) => queryClient.setQueryData(keys.sheet(sheet.lot.id), sheet),
    onSettled: () => {
      for (const key of ["costing", "godown", "production", "stitching", "packing", "dashboard"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}

export const useAddCost = () =>
  useCostingMutation(
    ({
      lotId,
      ...input
    }: {
      lotId: string;
      kind: ManualCostKind;
      amount: number;
      entryDate: string;
      note: string;
      reference: string | null;
    }) => unwrap(api.post<ApiSuccess<CostSheet>>(`/costing/lots/${lotId}/costs`, input)),
  );

export const useRemoveCost = () =>
  useCostingMutation(({ id, reason }: { id: string; reason: string }) =>
    unwrap(api.post<ApiSuccess<CostSheet>>(`/costing/costs/${id}/remove`, { reason })),
  );

export const useCompleteLot = () =>
  useCostingMutation((lotId: string) => unwrap(api.post<ApiSuccess<CostSheet>>(`/costing/lots/${lotId}/complete`, {})));

export const useReopenLot = () =>
  useCostingMutation(({ lotId, reason }: { lotId: string; reason: string }) =>
    unwrap(api.post<ApiSuccess<CostSheet>>(`/costing/lots/${lotId}/reopen`, { reason })),
  );
