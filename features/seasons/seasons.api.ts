"use client";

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
    /** Day after the last season ended; null before the first season. */
    earliestStart: string | null;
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
}

export interface SeasonFigures {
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
  /** Open work that stops the season ending now. */
  blockers: string[];
  cuttingPay: { karigarId: string; name: string; earned: string | null; pending: number; missingRates: string[] }[];
  figures: SeasonFigures;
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
  entries: { id: string; date: string; type: string; description: string; amount: string }[];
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

export interface SeasonSummary {
  season: Season;
  figures: SeasonFigures;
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

const KEY = ["seasons"] as const;

export const useSeasons = (enabled = true) =>
  useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<SeasonList>>("/seasons", { signal })),
    enabled,
    staleTime: 60_000,
  });

export const useCloseCheck = (id: string | null) =>
  useQuery({
    queryKey: [...KEY, id, "close-check"],
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<CloseCheck>>(`/seasons/${id}/close-check`, { signal })),
    enabled: Boolean(id),
  });

export const useSeasonSummary = (id: string | null) =>
  useQuery({
    queryKey: [...KEY, id, "summary"],
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<SeasonSummary>>(`/seasons/${id}/summary`, { signal })),
    enabled: Boolean(id),
  });

export const useCuttingMasters = (id: string | null) =>
  useQuery({
    queryKey: [...KEY, id, "cutting-pay"],
    queryFn: async ({ signal }) =>
      (await unwrap(api.get<ApiSuccess<{ masters: MasterSummary[] }>>(`/seasons/${id}/cutting-pay`, { signal })))
        .masters,
    enabled: Boolean(id),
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
    async ({ id, ...input }: { id: string; name?: string; notes?: string | null }) =>
      (await unwrap(api.patch<ApiSuccess<{ season: Season }>>(`/seasons/${id}`, input))).season,
  );

export const useEndSeason = () =>
  useSeasonMutation(
    async ({ id, payAtCut }: { id: string; payAtCut: boolean }) =>
      (await unwrap(api.post<ApiSuccess<{ season: Season }>>(`/seasons/${id}/end`, { payAtCut }))).season,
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
