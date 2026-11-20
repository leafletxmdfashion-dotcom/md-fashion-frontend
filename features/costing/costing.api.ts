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

export interface LotCostSummary {
  id: string;
  lotNumber: string;
  article: { code: string; name: string };
  fabricName: string;
  status: "DRAFT" | "ACTIVE" | "COMPLETED" | "CANCELLED";
  total: string;
  groups: { key: string; label: string; amount: string }[];
  pieces: { cut: number; good: number; packed: number };
  /** Null while nothing is packed. */
  perPiece: string | null;
  /** True once the lot is completed; until then the figure is provisional. */
  final: boolean;
}

export interface CostLine {
  id: string;
  kind: string;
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

export interface CostSheet {
  lot: LotCostSummary;
  lines: CostLine[];
}

export interface CostLotPage {
  lots: LotCostSummary[];
  total: number;
  totalCost: string;
}

const keys = {
  all: ["costing"] as const,
  lots: (filters: object) => ["costing", "lots", filters] as const,
  sheet: (id: string) => ["costing", "sheet", id] as const,
};

export const useCostLots = (filters: { search?: string; status?: string; page: number; pageSize: number }) =>
  useQuery({
    queryKey: keys.lots(filters),
    queryFn: ({ signal }) =>
      unwrap(
        api.get<ApiSuccess<CostLotPage>>("/costing/lots", {
          params: Object.fromEntries(
            Object.entries(filters).filter(([, value]) => value !== undefined && value !== ""),
          ),
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
  });

export const useCostSheet = (id: string | undefined) =>
  useQuery({
    queryKey: keys.sheet(id ?? ""),
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<CostSheet>>(`/costing/lots/${id}`, { signal })),
    enabled: Boolean(id),
  });

function useCostingMutation<T>(mutationFn: (input: T) => Promise<CostSheet>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: (sheet) => queryClient.setQueryData(keys.sheet(sheet.lot.id), sheet),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: keys.all }),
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
