import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

import type {
  BillInput,
  Fabric,
  FabricFilters,
  FabricOption,
  FabricPage,
  FabricOverview,
  FabricUpdateInput,
  Inward,
  InwardEditInput,
  InwardFilters,
  InwardInput,
  InwardPage,
  MovementFilters,
  MovementPage,
} from "../types/fabric.types";

export const fabricKeys = {
  all: ["fabric"] as const,
  list: (filters: FabricFilters) => [...fabricKeys.all, "list", filters] as const,
  options: () => [...fabricKeys.all, "options"] as const,
  detail: (id: string) => [...fabricKeys.all, "detail", id] as const,
  overview: (id: string) => [...fabricKeys.all, "overview", id] as const,
  inward: (id: string) => [...fabricKeys.all, "inward", id] as const,
  inwards: (filters: InwardFilters) => [...fabricKeys.all, "inwards", filters] as const,
  suppliers: () => [...fabricKeys.all, "suppliers"] as const,
  movements: (filters: MovementFilters) => [...fabricKeys.all, "movements", filters] as const,
};

/** Drops empty filters so they never reach the query string. */
function params(filters: object) {
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined && value !== ""));
}

// `signal` lets React Query cancel a request the user has already moved past
// (e.g. an older search), so a slow stale response can never overwrite a newer one.
export const fabricApi = {
  list(filters: FabricFilters, signal?: AbortSignal): Promise<FabricPage> {
    return unwrap(api.get<ApiSuccess<FabricPage>>("/fabrics", { params: params(filters), signal }));
  },

  async options(signal?: AbortSignal): Promise<FabricOption[]> {
    return (await unwrap(api.get<ApiSuccess<{ fabrics: FabricOption[] }>>("/fabrics/options", { signal }))).fabrics;
  },

  async get(id: string, signal?: AbortSignal): Promise<Fabric> {
    return (await unwrap(api.get<ApiSuccess<{ fabric: Fabric }>>(`/fabrics/${id}`, { signal }))).fabric;
  },

  async update({ id, ...input }: FabricUpdateInput & { id: string }): Promise<Fabric> {
    return (await unwrap(api.put<ApiSuccess<{ fabric: Fabric }>>(`/fabrics/${id}`, input))).fabric;
  },

  overview(id: string, signal?: AbortSignal): Promise<FabricOverview> {
    return unwrap(api.get<ApiSuccess<FabricOverview>>(`/fabrics/${id}/overview`, { signal }));
  },

  inwards(filters: InwardFilters, signal?: AbortSignal): Promise<InwardPage> {
    return unwrap(api.get<ApiSuccess<InwardPage>>("/fabrics/inwards", { params: params(filters), signal }));
  },

  async suppliers(signal?: AbortSignal): Promise<string[]> {
    return (await unwrap(api.get<ApiSuccess<{ suppliers: string[] }>>("/fabrics/inwards/suppliers", { signal })))
      .suppliers;
  },

  async createInward(input: InwardInput): Promise<Inward> {
    return (await unwrap(api.post<ApiSuccess<{ inward: Inward }>>("/fabrics/inwards", input))).inward;
  },

  async addBill({ id, ...input }: BillInput & { id: string }): Promise<{ inward: Inward; recostedBatches: number }> {
    return unwrap(
      api.post<ApiSuccess<{ inward: Inward; recostedBatches: number }>>(`/fabrics/inwards/${id}/bill`, input),
    );
  },

  async inward(id: string, signal?: AbortSignal): Promise<Inward> {
    return (await unwrap(api.get<ApiSuccess<{ inward: Inward }>>(`/fabrics/inwards/${id}`, { signal }))).inward;
  },

  /** Returns the live version: a new id when the date, quantity, rate or fabric changed. */
  async editInward({ id, ...input }: InwardEditInput & { id: string }): Promise<Inward> {
    return (await unwrap(api.patch<ApiSuccess<{ inward: Inward }>>(`/fabrics/inwards/${id}`, input))).inward;
  },

  async deleteInward({ id, reason, currentSeason }: { id: string; reason: string | null; currentSeason?: boolean }): Promise<void> {
    await api.delete(`/fabrics/inwards/${id}`, { data: { reason, currentSeason } });
  },

  movements(filters: MovementFilters, signal?: AbortSignal): Promise<MovementPage> {
    return unwrap(api.get<ApiSuccess<MovementPage>>("/fabrics/movements", { params: params(filters), signal }));
  },
};
