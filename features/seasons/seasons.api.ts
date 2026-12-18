"use client";

import type { FabricUnit } from "@/features/fabric/types/fabric.types";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

// Mirrors md_backend/src/modules/seasons (seasons.ts and season-pay.ts).

export interface Season {
  id: string;
  number: number;
  name: string;
  status: "OPEN" | "CLOSED";
  startDate: string;
  /** The day the admin ended it; null while open. */
  endDate: string | null;
  /** Days run so far (to today while open), both ends counted. */
  days: number;
  notes: string | null;
  startedBy: string;
  startedAt: string;
  closedBy: string | null;
  closedAt: string | null;
  /** What it closed with (saved when it ended); null while open. */
  figures: SeasonFigures | null;
}

export interface SeasonList {
  seasons: Season[];
  current: Season | null;
  next: {
    /** Last season's end date, to say when a start overlaps it; null before the first season. */
    lastEnd: string | null;
    suggestedStart: string;
    /** First date anything was posted on. */
    firstPosting: string | null;
    /** The last season's name, to suggest the next one from. */
    lastName: string | null;
  };
}

export interface StartInput {
  name: string;
  startDate: string;
  notes: string | null;
  /** The people reviewed and kept for this season. Left out: everyone active carries on. */
  rosterIds?: string[];
}

export interface SeasonFigures {
  /** Fabric per unit (kg, metres), never added across units. Missing on seasons closed before it was kept. */
  fabric?: { unit: FabricUnit; bought: number; used: number; left: number }[];
  /** Totals across units: only for seasons saved without `fabric`. */
  fabricBought: number;
  fabricUsed: number;
  fabricLeft: number;
  cut: number;
  stitched: number;
  packed: number;
  dispatched: number;
  godownLeft: number;
  openLots: number;
  /** Null without See prices & costs. */
  cost: number | null;
  /** Null without payments.view, as is payable. */
  cuttingPay: number | null;
  payable: number | null;
}

export interface CloseCheck {
  /** Open work that stops the season ending now, each with the page to clear it on. */
  blockers: { title: string; detail: string; href: string }[];
  cuttingPay: { karigarId: string; name: string; earned: string | null; pending: number; missingRates: string[] }[];
  /** Work in hand right now (open season only): carries on into the next season, never blocks. */
  inHand: {
    toIssue: number;
    withTeams: number;
    inRework: number;
    toPack: number;
    inGodown: number;
    pendingBills: number;
  } | null;
  figures: SeasonFigures;
  /** The end date offered (today, or the start day when that is later) and the last day work is dated. */
  end: { suggested: string; lastPosting: string | null };
}

export interface StatementLine {
  articleId: string;
  item: string;
  cut: number;
  stitched: number;
  pending: number;
  paid: number;
  rate: string | null;
  amount: string;
  lots: { lotId: string; lotNumber: string; date: string; cut: number; stitched: number }[];
}

export interface StatementTotals {
  cut: number;
  stitched: number;
  pending: number;
  earned: string;
  opening: string;
  kharcha: string;
  other: string;
  net: string;
}

export interface Statement {
  season: { id: string; name: string; status: Season["status"]; from: string; to: string };
  karigar: { id: string; number: number; name: string; category: string };
  settled: boolean;
  paidAtCut: number;
  lines: StatementLine[];
  totals: StatementTotals;
  missingRates: string[];
  /** The season's own ledger entries; `taken` ones make up the kharcha, the rest "other". */
  entries: {
    id: string;
    date: string;
    type: string;
    kind: string;
    kindName: string | null;
    taken: boolean;
    description: string;
    amount: string;
  }[];
}

export interface MasterSummary {
  karigar: Statement["karigar"];
  settled: boolean;
  totals: StatementTotals;
  items: number;
  missingRates: string[];
}

export interface SeasonRate {
  articleId: string;
  item: string;
  code: string;
  cut: number;
  rate: string | null;
}

/**
 * The season area by area (seasons/season-summary.ts). A section is null without the right to see
 * it; money (amount, earned) is null without its right. Each `other` is the rest of the movement,
 * so opening + flows + other = closing.
 */
export interface SeasonSections {
  purchases:
    | {
        fabric: string;
        unit: string;
        purchases: number;
        suppliers: number;
        quantity: number;
        amount: number | null;
        pendingBills: number;
      }[]
    | null;
  fabric:
    | {
        fabric: string;
        unit: string;
        opening: number;
        bought: number;
        toCutting: number;
        other: number;
        closing: number;
      }[]
    | null;
  cutting: {
    byItem: {
      item: string;
      cuttings: number;
      lots: number;
      issued: number;
      used: number;
      wastage: number;
      pieces: number;
    }[];
    byMaster: { master: string; cuttings: number; used: number; wastage: number; pieces: number }[];
  } | null;
  stitching:
    | {
        holder: string;
        issued: number;
        received: number;
        good: number;
        rework: number;
        reject: number;
        earned: number | null;
      }[]
    | null;
  quality: {
    received: number;
    sentToRework: number;
    rejected: number;
    recovered: number;
    failed: number;
    reasons: { stage: string; reason: string; pieces: number }[];
  } | null;
  packing:
    | { team: string; entries: number; lots: number; pieces: number; earned: number | null; ratePending: number }[]
    | null;
  godown:
    | {
        item: string;
        code: string;
        opening: number;
        packed: number;
        imported: number;
        dispatched: number;
        other: number;
        closing: number;
      }[]
    | null;
  payments:
    | {
        person: string;
        category: string;
        opening: number;
        earned: number;
        paid: number;
        other: number;
        closing: number;
      }[]
    | null;
  costs: { kind: string; amount: number }[] | null;
  /** Lots with work in hand the day before the season started, and how much of it is left now. */
  carried:
    | {
        lotId: string;
        lot: string;
        item: string;
        notIssued: number;
        withJogadi: number;
        inRework: number;
        toPack: number;
        leftNow: number;
      }[]
    | null;
}

export interface SeasonSummary {
  season: Season;
  figures: SeasonFigures;
  sections: SeasonSections;
  /** The season before, whose stock and unfinished work this one carried in. */
  previous: { id: string; name: string } | null;
  lots: {
    lotId: string;
    lotNumber: string;
    item: string;
    status: string;
    productionDate: string;
    cut: number;
    stitched: number;
    packed: number;
    /** Started before this season. */
    carriedIn: boolean;
    /** Still open after this season ended. */
    carriesOn: boolean;
  }[];
}

/** The season list (useSeasons): every other season query sits under it. */
export const SEASONS_KEY = ["seasons"] as const;
const KEY = SEASONS_KEY;

export const useSeasons = (enabled = true) =>
  useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<SeasonList>>("/seasons", { signal })),
    enabled,
    staleTime: 60_000,
  });

/** `fresh`: always asked again when the caller mounts (the end-season wizard acts on it). */
export const useCloseCheck = (id: string | null, fresh = false) =>
  useQuery({
    queryKey: [...KEY, id, "close-check"],
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<CloseCheck>>(`/seasons/${id}/close-check`, { signal })),
    enabled: Boolean(id),
    refetchOnMount: fresh ? "always" : true,
  });

export const useSeasonSummary = (id: string | null) =>
  useQuery({
    queryKey: [...KEY, id, "summary"],
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<SeasonSummary>>(`/seasons/${id}/summary`, { signal })),
    enabled: Boolean(id),
  });

export const useCuttingMasters = (id: string | null, fresh = false) =>
  useQuery({
    queryKey: [...KEY, id, "cutting-pay"],
    queryFn: async ({ signal }) =>
      (await unwrap(api.get<ApiSuccess<{ masters: MasterSummary[] }>>(`/seasons/${id}/cutting-pay`, { signal })))
        .masters,
    enabled: Boolean(id),
    refetchOnMount: fresh ? "always" : true,
  });

export const useStatement = (id: string | null, karigarId: string | null) =>
  useQuery({
    queryKey: [...KEY, id, "cutting-pay", karigarId],
    queryFn: ({ signal }) =>
      unwrap(api.get<ApiSuccess<Statement>>(`/seasons/${id}/cutting-pay/${karigarId}`, { signal })),
    enabled: Boolean(id && karigarId),
  });

export const useSeasonRates = (id: string | null) =>
  useQuery({
    queryKey: [...KEY, id, "rates"],
    queryFn: async ({ signal }) =>
      (await unwrap(api.get<ApiSuccess<{ rates: SeasonRate[] }>>(`/seasons/${id}/rates`, { signal }))).rates,
    enabled: Boolean(id),
  });

/** Everything season-related is refreshed after a change: rates move statements and lot costs. */
function useSeasonMutation<T, R>(mutationFn: (input: T) => Promise<R>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: KEY });
      // Season pay and closing touch ledgers, lot costs and stock views.
      void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
    },
  });
}

export const useStartSeason = () =>
  useSeasonMutation(
    async (input: StartInput) => (await unwrap(api.post<ApiSuccess<{ season: Season }>>("/seasons", input))).season,
  );

export const useUpdateSeason = () =>
  useSeasonMutation(
    async ({ id, ...input }: { id: string; name?: string; notes?: string | null; startDate?: string }) =>
      (await unwrap(api.patch<ApiSuccess<{ season: Season }>>(`/seasons/${id}`, input))).season,
  );

export const useEndSeason = () =>
  useSeasonMutation(
    async ({ id, payAtCut, endDate }: { id: string; payAtCut: boolean; endDate: string }) =>
      (await unwrap(api.post<ApiSuccess<{ season: Season }>>(`/seasons/${id}/end`, { payAtCut, endDate }))).season,
  );

export const useReopenSeason = () =>
  useSeasonMutation(
    async ({ id, reason }: { id: string; reason: string }) =>
      (await unwrap(api.post<ApiSuccess<{ season: Season }>>(`/seasons/${id}/reopen`, { reason }))).season,
  );

export const useSetSeasonRate = () =>
  useSeasonMutation(
    async ({ id, articleId, rate }: { id: string; articleId: string; rate: number }) =>
      (await unwrap(api.put<ApiSuccess<{ rates: SeasonRate[] }>>(`/seasons/${id}/rates`, { articleId, rate }))).rates,
  );
