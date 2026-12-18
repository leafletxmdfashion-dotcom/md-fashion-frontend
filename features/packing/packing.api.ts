"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { RateChange } from "@/features/stitching/types/stitching.types";
import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

// Mirrors md_backend/src/modules/packing. Money fields are null without costing.view.

export type ListFilters = Record<string, string | number | undefined>;

export interface QueueLot {
  lot: { id: string; lotNumber: string; articleName: string; articleCode: string };
  sizes: { size: string; good: number; packed: number; waiting: number }[];
  good: number;
  packed: number;
  waiting: number;
}

export interface PackingQueue {
  lots: QueueLot[];
  /** Lots matching the filters (all of them when no page was asked for). */
  total: number;
  totals: { good: number; packed: number; waiting: number };
}

export interface PackingSummary {
  waiting: number;
  packedToday: number;
  packedThisMonth: number;
  packedTotal: number;
  entriesToday: number;
  packersToday: number;
  earningThisMonth: string | null;
}

/** Who packed: a packing team, one person, or nobody paid (NONE: name reads "No packing pay"). */
export interface PackedBy {
  kind: "TEAM" | "PERSON" | "NONE";
  id: string | null;
  name: string;
}

/** ASSIGNED: a team or person is paid (the rate may be pending). UNASSIGNED: no packing pay. */
export type PackPayMode = "ASSIGNED" | "UNASSIGNED";

export interface PackingEntryRow {
  id: string;
  number: number;
  date: string;
  status: "POSTED" | "REVERSED";
  lot: { id: string; lotNumber: string; articleName: string };
  packedBy: PackedBy;
  payMode: PackPayMode;
  pieces: number;
  sizes: string;
  rate: string | null;
  /** True while the rate per piece is still to be set: nothing is paid yet. */
  ratePending: boolean;
  earning: string | null;
}

export interface PackingEntryPage {
  entries: PackingEntryRow[];
  total: number;
  /** ratePending: posted entries whose rate is still to be set (whatever the filters). */
  summary: { entries: number; pieces: number; earning: string | null; ratePending: number };
}

export interface PackingEntry {
  id: string;
  number: number;
  status: "POSTED" | "REVERSED";
  date: string;
  lot: { id: string; lotNumber: string; articleName: string };
  packedBy: PackedBy;
  /** The team as it was when packed, each with their equal share of the pay (null without money). */
  members: { karigarId: string; name: string; earning: string | null }[];
  payMode: PackPayMode;
  pieces: number;
  rate: string | null;
  ratePending: boolean;
  /** Every rate set or change, oldest first; null without money. */
  rateChanges: RateChange[] | null;
  earning: string | null;
  notes: string | null;
  lines: { sizeLabel: string; quantity: number }[];
  createdBy: string;
  createdAt: string;
  reversal: { at: string; by: string | null; reason: string | null } | null;
}

export interface PackingLineRow {
  id: string;
  date: string;
  entry: { id: string; number: number };
  packedBy: PackedBy;
  lot: { id: string; lotNumber: string };
  articleName: string;
  sizeLabel: string;
  quantity: number;
}

export interface PackingLinePage {
  lines: PackingLineRow[];
  total: number;
  pieces: number;
}

export interface PackerPage {
  staff: PackerRow[];
  total: number;
  totals: { pieces: number; earned: string | null };
}

/** A packing team (or, for entries from before teams, one person) and what it packed. */
export interface PackerRow {
  id: string;
  kind: "TEAM" | "PERSON";
  code: string;
  name: string;
  /** Current members of a team. */
  members: string | null;
  entries: number;
  pieces: number;
  lots: number;
  items: string;
  firstDate: string;
  lastDate: string;
  earned: string | null;
}

export interface PackInput {
  lotId: string;
  /** A packing team, or packerId for one person packing on their own. */
  teamId?: string;
  packerId?: string;
  /** UNASSIGNED: no team, person or rate; the pieces go to the godown with no packing pay. */
  payMode?: PackPayMode;
  /** Null = rate pending: set it later from the entry. */
  rate: number | null;
  packDate: string;
  notes: string | null;
  lines: { sizeLabel: string; quantity: number }[];
}

export const packingNumber = (number: number) => `PK-${String(number).padStart(4, "0")}`;

export const packingKeys = {
  all: ["packing"] as const,
  queue: (filters: ListFilters) => [...packingKeys.all, "queue", filters] as const,
  summary: () => [...packingKeys.all, "summary"] as const,
  entries: (filters: ListFilters) => [...packingKeys.all, "entries", filters] as const,
  entry: (id: string) => [...packingKeys.all, "entry", id] as const,
  lines: (filters: ListFilters) => [...packingKeys.all, "lines", filters] as const,
  staff: (filters: ListFilters) => [...packingKeys.all, "staff", filters] as const,
  lastRate: (lotId: string, teamId: string) => [...packingKeys.all, "last-rate", lotId, teamId] as const,
};

/** Drops empty filters so they never reach the query string. */
export function params(filters: ListFilters) {
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined && value !== ""));
}

export const POSTING = { timeout: 60_000 };

export const packingApi = {
  queue: (filters: ListFilters, signal?: AbortSignal) =>
    unwrap(api.get<ApiSuccess<PackingQueue>>("/packing/queue", { params: params(filters), signal })),
  summary: (signal?: AbortSignal) => unwrap(api.get<ApiSuccess<PackingSummary>>("/packing/summary", { signal })),
  entries: (filters: ListFilters, signal?: AbortSignal) =>
    unwrap(api.get<ApiSuccess<PackingEntryPage>>("/packing/entries", { params: params(filters), signal })),
  async entry(id: string, signal?: AbortSignal, seasonId?: string) {
    return (await unwrap(api.get<ApiSuccess<{ entry: PackingEntry }>>(`/packing/entries/${id}`, { signal, params: seasonId ? { seasonId } : undefined }))).entry;
  },
  lines: (filters: ListFilters, signal?: AbortSignal) =>
    unwrap(api.get<ApiSuccess<PackingLinePage>>("/packing/lines", { params: params(filters), signal })),
  staff: (filters: ListFilters, signal?: AbortSignal) =>
    unwrap(api.get<ApiSuccess<PackerPage>>("/packing/staff", { params: params(filters), signal })),
  async lastRate(lotId: string, teamId: string, signal?: AbortSignal) {
    return (
      await unwrap(
        api.get<ApiSuccess<{ rate: string | null }>>("/packing/last-rate", {
          params: params({ lotId, teamId }),
          signal,
        }),
      )
    ).rate;
  },
  async pack(input: PackInput) {
    return (await unwrap(api.post<ApiSuccess<{ entry: PackingEntry }>>("/packing/entries", input, POSTING))).entry;
  },
  async setRate({ id, rate, reason }: { id: string; rate: number; reason: string | null }) {
    return (
      await unwrap(
        api.post<ApiSuccess<{ entry: PackingEntry }>>(`/packing/entries/${id}/rate`, { rate, reason }, POSTING),
      )
    ).entry;
  },

  /** Delete (reason optional). Refused with the dispatches that took its pieces; the dialog previews those. */
  async remove({ id, reason, currentSeason }: { id: string; reason: string | null; currentSeason?: boolean }): Promise<void> {
    await api.delete(`/packing/entries/${id}`, { ...POSTING, data: { reason, currentSeason } });
  },
};

/** Lots waiting to be packed; without a page, every one (e.g. for the pack dialog's lot picker). */
export const usePackingQueue = (filters: ListFilters = {}) =>
  useQuery({
    queryKey: packingKeys.queue(filters),
    queryFn: ({ signal }) => packingApi.queue(filters, signal),
    placeholderData: keepPreviousData,
  });

export const usePackingSummary = (enabled = true) =>
  useQuery({ queryKey: packingKeys.summary(), queryFn: ({ signal }) => packingApi.summary(signal), enabled });

export const usePackingEntries = (filters: ListFilters) =>
  useQuery({
    queryKey: packingKeys.entries(filters),
    queryFn: ({ signal }) => packingApi.entries(filters, signal),
    placeholderData: keepPreviousData,
  });

export const usePackingEntry = (id: string | undefined, seasonId?: string) =>
  useQuery({
    queryKey: seasonId ? [...packingKeys.entry(id ?? ""), seasonId] : packingKeys.entry(id ?? ""),
    queryFn: ({ signal }) => packingApi.entry(id!, signal, seasonId),
    enabled: Boolean(id),
  });

export const usePackingLines = (filters: ListFilters) =>
  useQuery({
    queryKey: packingKeys.lines(filters),
    queryFn: ({ signal }) => packingApi.lines(filters, signal),
    placeholderData: keepPreviousData,
  });

export const usePackers = (filters: ListFilters) =>
  useQuery({
    queryKey: packingKeys.staff(filters),
    queryFn: ({ signal }) => packingApi.staff(filters, signal),
    placeholderData: keepPreviousData,
  });

/**
 * Downstream postings move pieces, stock and money at once: packing, the godown, payments,
 * stitching (receipt reversal rules) and production (lot cost) all refresh. Not awaited.
 */
export function useFlowMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSettled: () => {
      for (const key of ["packing", "godown", "payments", "stitching", "production", "history", "corrections"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}

/** The rate last used to pack this item (same team first), to prefill the form; null without money. */
export const useLastPackingRate = (lotId: string, teamId: string, enabled: boolean) =>
  useQuery({
    queryKey: packingKeys.lastRate(lotId, teamId),
    queryFn: ({ signal }) => packingApi.lastRate(lotId, teamId, signal),
    enabled: enabled && Boolean(lotId),
  });

export const usePack = () => useFlowMutation(packingApi.pack);

export const useDeletePacking = () => useFlowMutation(packingApi.remove);

export const useSetPackingRate = () => useFlowMutation(packingApi.setRate);
