"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { useSeason } from "@/features/seasons/season-context";

import { ApiError } from "@/lib/api-client";

import { authApi } from "../api/auth.api";
import { authKeys } from "../api/auth.keys";

/** Rights that post work dated in a season: hidden while a past season is shown. */
const SEASON_WORK: ReadonlySet<string> = new Set([
  "fabric.inward",
  "fabric.adjust",
  "fabric.reverse",
  "production.manage",
  "cutting.issue",
  "cutting.finalize",
  "cutting.reverse",
  "stitching.issue",
  "stitching.receive",
  "stitching.rework",
  "stitching.reverse",
  "packing.manage",
  "godown.manage",
  "godown.import",
  "costing.manage",
  "rates.manage",
  "payments.manage",
  "corrections.self",
  "corrections.cascade",
]);

/**
 * TanStack Query owns authentication state. `data === null` means signed out;
 * refetching on focus picks up server-side revocation (logout elsewhere, disable).
 */
export function useCurrentUser() {
  const query = useQuery({
    queryKey: authKeys.me(),
    queryFn: authApi.getCurrentUser,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    // One quick retry for a dropped connection. A server error surfaces at once: AuthGuard
    // then shows a reconnecting screen (first load) or keeps the cached user (mid-use).
    retry: (failureCount, error) => failureCount < 1 && error instanceof ApiError && error.code === "NETWORK_ERROR",
    retryDelay: 500,
  });
  const season = useSeason();
  // Only while another season is open: with none open, the controls stay so that using one offers
  // to start the next season (see SeasonGateProvider) instead of vanishing without a word.
  const archive = Boolean(season?.archive && season.current);
  const data = query.data;
  // A past season is read-only: without the rights that post season work, every create, edit and
  // reverse control for it hides at once (the API refuses anything dated in it anyway). Things that
  // belong to no season (people, roles, settings, renaming a fabric) stay as they are.
  const user = useMemo(
    () =>
      archive && data
        ? { ...data, permissions: data.permissions.filter((key) => !SEASON_WORK.has(key)) }
        : data,
    [archive, data],
  );

  return archive ? ({ ...query, data: user } as typeof query) : query;
}
