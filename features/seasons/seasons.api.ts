"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

// Mirrors md_backend/src/modules/seasons.

export type SeasonKind = "SUMMER" | "WINTER" | "OTHER";

export interface Season {
  id: string;
  number: number;
  name: string;
  kind: SeasonKind;
  /** Nepali (BS) year, e.g. 2082. */
  year: number;
  status: "OPEN" | "CLOSED";
  startDate: string;
  plannedEnd: string;
  endDate: string | null;
  /** Days run so far (to today while open), both ends counted. */
  days: number;
  plannedDays: number;
  /** Open season: days past its planned end. */
  overdueDays: number;
  notes: string | null;
  startedBy: string;
  startedAt: string;
  closedBy: string | null;
  closedAt: string | null;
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
    suggestedKind: SeasonKind | null;
    lastYear: number | null;
  };
}

export interface StartInput {
  name: string;
  kind: SeasonKind;
  year: number;
  startDate: string;
  plannedEnd: string;
  notes: string | null;
}

const KEY = ["seasons"] as const;

export const useSeasons = (enabled = true) =>
  useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<SeasonList>>("/seasons", { signal })),
    enabled,
    staleTime: 60_000,
  });

function useSeasonMutation<T>(mutationFn: (input: T) => Promise<Season>) {
  const queryClient = useQueryClient();

  return useMutation({ mutationFn, onSettled: () => void queryClient.invalidateQueries({ queryKey: KEY }) });
}

export const useStartSeason = () =>
  useSeasonMutation(
    async (input: StartInput) => (await unwrap(api.post<ApiSuccess<{ season: Season }>>("/seasons", input))).season,
  );

export const useUpdateSeason = () =>
  useSeasonMutation(
    async ({ id, ...input }: { id: string } & Partial<Omit<StartInput, "startDate">>) =>
      (await unwrap(api.patch<ApiSuccess<{ season: Season }>>(`/seasons/${id}`, input))).season,
  );

export const useEndSeason = () =>
  useSeasonMutation(
    async ({ id, endDate }: { id: string; endDate: string }) =>
      (await unwrap(api.post<ApiSuccess<{ season: Season }>>(`/seasons/${id}/end`, { endDate }))).season,
  );
