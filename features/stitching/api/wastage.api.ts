"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { useFlowMutation } from "@/features/packing/packing.api";
import type { RecordedSource, WastageSourceRef } from "@/features/wastage/wastage-sources";
import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

import { stitchingKeys } from "./stitching.api";

export type WastageStatus = "POSTED" | "REVERSED";

export interface WastageEntry {
  id: string;
  number: number;
  code: string;
  date: string;
  status: WastageStatus;
  lot: { id: string; lotNumber: string; status: string };
  article: { id: string; code: string; name: string };
  pieces: number;
  issue: {
    id: string;
    number: number;
    code: string;
    teamName: string;
    operation: string;
    rate: string | null;
    ratePending: boolean;
  } | null;
  progress: { received: number; good: number; packed: number };
  notes: string | null;
  reversible: boolean;
  createdBy: string;
  createdAt: string;
  reversal: { at: string; by: string | null; reason: string | null } | null;
  /** The offcut or fabric the items were made from; null when none was recorded. */
  source: RecordedSource | null;
}

export interface WastageEntryDetail extends WastageEntry {
  lines: { size: string; quantity: number }[];
}

export interface WastagePage {
  entries: WastageEntry[];
  total: number;
  /** Pieces made by the posted entries shown, and how many different items. */
  pieces: number;
  items: number;
  /** Of those: pieces the teams still hold, and entries whose rate is still to be set. */
  withTeam: number;
  ratePending: number;
}

/** One form: several items, each in sizes; every item becomes its own lot, issued to one team. */
export interface WastageInput {
  entryDate: string;
  operation: string;
  teamId?: string;
  karigarId?: string;
  notes: string | null;
  /** What the items were made from. Optional: a reference for tracing, never a quantity. */
  source?: WastageSourceRef;
  items: {
    article: { id: string } | { name: string; code: null };
    rate: number | null;
    sizes: { sizeLabel: string; quantity: number }[];
  }[];
}

const wastageKeys = {
  entries: (filters: object) => [...stitchingKeys.all, "wastage", "entries", filters] as const,
  entry: (id: string) => [...stitchingKeys.all, "wastage", "entry", id] as const,
};

// Postings touch cost and stitching in one transaction; allow for a far-away database.
const POSTING = { timeout: 60_000 };

const clean = (filters: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined && value !== ""));

export const wastageApi = {
  entries(filters: Record<string, unknown>, signal?: AbortSignal): Promise<WastagePage> {
    return unwrap(
      api.get<ApiSuccess<WastagePage>>("/wastage/entries", {
        params: clean(filters),
        signal,
      }),
    );
  },

  async entry(id: string, signal?: AbortSignal): Promise<WastageEntryDetail> {
    return (await unwrap(api.get<ApiSuccess<{ entry: WastageEntryDetail }>>(`/wastage/entries/${id}`, { signal })))
      .entry;
  },

  /** One submission, one key: a retry after a lost reply returns the same entries. */
  async create({ idempotencyKey, ...input }: WastageInput & { idempotencyKey: string }): Promise<WastageEntryDetail[]> {
    return (
      await unwrap(
        api.post<ApiSuccess<{ entries: WastageEntryDetail[] }>>("/wastage/entries", input, {
          ...POSTING,
          headers: { "Idempotency-Key": idempotencyKey },
        }),
      )
    ).entries;
  },

  /** Refused with the receipts built on it; the dialog previews those first. Reason optional. */
  async remove({ id, reason }: { id: string; reason: string | null }): Promise<void> {
    await api.delete(`/wastage/entries/${id}`, { ...POSTING, data: { reason } });
  },
};

export const useWastageEntries = (filters: Record<string, unknown>) =>
  useQuery({
    queryKey: wastageKeys.entries(filters),
    queryFn: ({ signal }) => wastageApi.entries(filters, signal),
    placeholderData: keepPreviousData,
  });

export const useWastageEntry = (id: string | null) =>
  useQuery({
    queryKey: wastageKeys.entry(id ?? ""),
    queryFn: ({ signal }) => wastageApi.entry(id!, signal),
    enabled: Boolean(id),
  });

/** Refreshes stitching, packing, godown and production views after posting. */
export const useMakeFromWastage = () => useFlowMutation(wastageApi.create);

export const useRemoveWastage = () => useFlowMutation(wastageApi.remove);
