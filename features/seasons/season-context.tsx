"use client";

import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";

import { authApi } from "@/features/auth/api/auth.api";
import { authKeys } from "@/features/auth/api/auth.keys";
import { todayISO } from "@/features/fabric/lib/format";

import { useSeasons, type Season } from "./seasons.api";

// The season every screen is showing. It comes from ?season= in the link (so it survives reloads
// and can be shared), else the open season, else (none open) the last one that ended. A past
// season is shown read-only ("archive"): see useCurrentUser. Lists keep to its dates (see
// useDataTableState), stock and balances are read as at its last day (useSeasonAsOf).

export interface SeasonView {
  seasons: Season[];
  /** The seasons have been read (false while loading, and without seasons.view). */
  loaded: boolean;
  /** The open season, if any. */
  current: Season | null;
  /** The season being shown; null for "all seasons" or before the first season. */
  season: Season | null;
  /** "All seasons" was chosen: no dates applied. */
  all: boolean;
  /** Showing a season that has ended: read-only. */
  archive: boolean;
  /** The shown season's dates (to = its end, or today while open). */
  range: { from: string; to: string } | null;
  /** Show another season (its slug), "all", or null for the default (the open season). */
  choose: (slug: string | null) => void;
}

const SeasonContext = createContext<SeasonView | null>(null);

/** An open season that starts in the future runs "to" its start, never before it. */
const latest = (a: string, b: string) => (a > b ? a : b);

/** "Summer 2082" → "summer-2082": the season as it appears in links. */
export const seasonSlug = (season: Pick<Season, "name">) =>
  season.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export function SeasonProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // The signed-in user straight from the cache (useCurrentUser reads this context).
  const user = useQuery({ queryKey: authKeys.me(), queryFn: authApi.getCurrentUser, staleTime: 30_000 }).data;
  const allowed = Boolean(user?.permissions.includes("seasons.view"));
  const list = useSeasons(allowed).data;
  const fromLink = params.get("season");
  // The choice outlives a page change: links inside the app do not carry ?season=.
  const [chosen, setChosen] = useState<string | null>(fromLink);
  const [seen, setSeen] = useState(fromLink);

  if (fromLink !== seen) {
    setSeen(fromLink);

    if (fromLink) setChosen(fromLink);
  }

  // A page reached without ?season= keeps showing the chosen season.
  useEffect(() => {
    if (!chosen || fromLink) return;

    const next = new URLSearchParams(window.location.search);

    next.set("season", chosen);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }, [chosen, fromLink, pathname, router]);

  const seasons = list?.seasons ?? [];
  const current = list?.current ?? null;
  const all = chosen === "all";
  const picked = chosen && !all ? (seasons.find((season) => seasonSlug(season) === chosen) ?? null) : null;
  const season = all ? null : (picked ?? current ?? seasons.find((item) => item.status === "CLOSED") ?? null);

  const choose = (slug: string | null) => {
    const next = new URLSearchParams(window.location.search);
    // Showing the open season is the default: drop the parameter.
    const value = slug && (slug === "all" || slug !== (current ? seasonSlug(current) : null)) ? slug : null;

    next.delete("page");

    if (value) next.set("season", value);
    else next.delete("season");

    // The link still shows the old season until the router catches up; only its change is adopted.
    setChosen(value);

    const query = next.toString();

    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const view: SeasonView = {
    seasons,
    loaded: list !== undefined,
    current,
    season,
    all,
    archive: season?.status === "CLOSED",
    range: season ? { from: season.startDate, to: season.endDate ?? latest(season.startDate, todayISO()) } : null,
    choose,
  };

  return <SeasonContext.Provider value={view}>{children}</SeasonContext.Provider>;
}

/** The season being shown, or null outside the app shell (sign-in pages, tests). */
export function useSeason(): SeasonView | null {
  return useContext(SeasonContext);
}

/**
 * For stock and balance screens: in a past season, read them as at its last day (asOf) with
 * period figures from its first (from). Empty otherwise: today's figures.
 */
export function useSeasonAsOf(): { asOf?: string; from?: string; seasonId?: string } {
  const view = useSeason();

  return view?.archive && view.range && view.season ? { asOf: view.range.to, from: view.range.from, seasonId: view.season.id } : {};
}
