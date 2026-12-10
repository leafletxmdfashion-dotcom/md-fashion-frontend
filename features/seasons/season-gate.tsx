"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { authApi } from "@/features/auth/api/auth.api";
import { authKeys } from "@/features/auth/api/auth.keys";
import { hasPermission } from "@/features/auth/lib/permissions";
import { ApiError, onApiError, setWriteGuard } from "@/lib/api-client";
import { formatDate } from "@/lib/dates";

import { useSeason } from "./season-context";
import { postsSeasonWork } from "./season-work";
import { SEASONS_KEY, useSeasons, type SeasonList } from "./seasons.api";
import { StartSeasonDialog, type StartSeasonIntro } from "./start-season-dialog";

// Every piece of work is dated in a season, so with none open (a new database, or the last one
// ended) nothing can be posted. The controls stay on screen; using one asks for a season first:
// - an add button wrapped in <NeedsSeason> opens the dialog straight away, and carries on after;
// - any other write that posts season work is refused in the browser before it is sent
//   (setWriteGuard), as the API would refuse it, and the dialog explains;
// - a refusal from the API (SEASON_NOT_OPEN: e.g. a season ended in another tab) does the same.
// Admins (seasons.manage) start the season right there; everyone else is told who can.

/** Why the dialog is up, and what to carry on with once the season has started. */
interface Asking {
  reason: "action" | "refused";
  then?: () => void;
}

export interface SeasonGate {
  /** No season is open, so nothing can be posted. False until the seasons are known. */
  closed: boolean;
  /** Whether season work must ask first now: closed, unless this is what a new season carries on with. */
  blocked: () => boolean;
  /** Asks for a season: the start dialog, or who can start one. `then` runs once it has started. */
  prompt: (then?: () => void) => void;
  /** onClickCapture for controls that post work: while closed, stops the click and asks first. */
  intercept: (event: React.MouseEvent<HTMLElement>) => void;
}

const SeasonGateContext = createContext<SeasonGate | null>(null);

/** The gate, or null outside the app shell (sign-in pages, tests). */
export function useSeasonGate(): SeasonGate | null {
  return useContext(SeasonGateContext);
}

/** Why nothing can be posted, as the API says it. */
function refusal(first: boolean): ApiError {
  return new ApiError(
    409,
    "SEASON_NOT_OPEN",
    first
      ? "No season has started yet. Start the first season before adding work."
      : "No season is open. Start the next season on the Seasons page first.",
  );
}

/** "Kartik 2083 ended on 5 Dec 2026": the last season, when there was one. */
function lastEnded(list: SeasonList | undefined): string | null {
  const { lastName, earliestStart } = list?.next ?? {};

  return lastName && earliestStart ? `${lastName} ended on ${formatDate(earliestStart)}` : null;
}

export function SeasonGateProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const view = useSeason();
  // Straight from the cache: useCurrentUser drops posting rights while a past season is shown.
  const user = useQuery({ queryKey: authKeys.me(), queryFn: authApi.getCurrentUser, staleTime: 30_000 }).data;
  const canStart = hasPermission(user, "seasons.manage");
  const list = useSeasons(hasPermission(user, "seasons.view")).data;
  const closed = Boolean(view?.loaded && !view.current);
  const first = (view?.seasons.length ?? 0) === 0;
  const [asking, setAsking] = useState<Asking | null>(null);
  const [wasClosed, setWasClosed] = useState(closed);
  // Set while what a new season carries on with runs, so it is not stopped a second time.
  const replaying = useRef(false);

  // A season started elsewhere (another tab, another admin): nothing left to ask.
  if (wasClosed !== closed) {
    setWasClosed(closed);

    if (!closed) setAsking(null);
  }

  // One question at a time: a refusal behind the dialog keeps what the first one carries on with.
  const ask = useCallback((reason: Asking["reason"], then?: () => void) => {
    setAsking((current) => current ?? { reason, then });
  }, []);

  // While closed, season work is refused here, before the CSRF token is even fetched.
  useEffect(() => {
    if (!closed) return;

    setWriteGuard((method, path) => (postsSeasonWork(method, path) ? refusal(first) : null));

    return () => setWriteGuard(null);
  }, [closed, first]);

  // Refused here or by the API: explain, and re-read the seasons (one may have ended elsewhere).
  useEffect(
    () =>
      onApiError((error) => {
        if (error.code !== "SEASON_NOT_OPEN") return;

        void queryClient.invalidateQueries({ queryKey: SEASONS_KEY, exact: true });
        ask("refused");
      }),
    [ask, queryClient],
  );

  const intercept = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      if (!closed || replaying.current) return;

      const control = (event.target as Element).closest<HTMLElement>("a, button, [role='menuitem']");

      if (!control || !event.currentTarget.contains(control) || control.matches(":disabled, [aria-disabled='true']")) {
        return;
      }

      // Neither the form nor the page opens: the season comes first.
      event.preventDefault();
      event.stopPropagation();
      ask("action", () => {
        if (control.isConnected) control.click();
      });
    },
    [ask, closed],
  );

  const gate = useMemo<SeasonGate>(
    () => ({ closed, blocked: () => closed && !replaying.current, prompt: (next) => ask("action", next), intercept }),
    [ask, closed, intercept],
  );

  const dismiss = () => setAsking(null);

  const started = async (next?: () => void) => {
    dismiss();

    // A past season picked in the link would stay on screen read-only: show the new one.
    if (new URLSearchParams(window.location.search).has("season")) view?.choose(null);

    await queryClient.refetchQueries({ queryKey: SEASONS_KEY, exact: true });

    // After the new season has rendered, so the control it repeats is back to normal.
    if (!next) return;

    requestAnimationFrame(() => {
      replaying.current = true;

      try {
        next();
      } finally {
        replaying.current = false;
      }
    });
  };

  const ended = lastEnded(list);
  let dialog: React.ReactNode = null;

  if (asking && canStart && list) {
    const intro: StartSeasonIntro = {
      title: first ? "Start your first season" : "Start the next season",
      description:
        asking.reason === "refused"
          ? first
            ? "Nothing was saved: work is recorded in a season, and none has started yet. Start the first one, then save again."
            : `Nothing was saved: ${ended ?? "the last season ended"} and no season is open. Start the next one, then save again.`
          : first
            ? "Purchases, cutting, stitching, packing and payments are all recorded in a season. Start your first one to begin adding work."
            : `${ended ?? "The last season ended"}, so new work has no season to go in. Start the next one to carry on.`,
      submitLabel: asking.then ? "Start season and continue" : "Start season",
    };

    dialog = (
      <StartSeasonDialog
        // A refusal re-reads the seasons while this is up: suggest from the latest (name, start).
        key={`${list.seasons.length}:${list.next.lastName}:${list.next.earliestStart}`}
        data={list}
        intro={intro}
        onOpenChange={(value) => (value ? undefined : dismiss())}
        onStarted={() => void started(asking.then)}
      />
    );
  } else if (asking) {
    dialog = <NoSeasonDialog first={first} ended={ended} refused={asking.reason === "refused"} onClose={dismiss} />;
  }

  return (
    <SeasonGateContext.Provider value={gate}>
      {children}
      {dialog}
    </SeasonGateContext.Provider>
  );
}

/** For someone who cannot start a season: why nothing can be added, and who can fix it. */
function NoSeasonDialog({
  first,
  ended,
  refused,
  onClose,
}: {
  first: boolean;
  ended: string | null;
  refused: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(value) => (value ? undefined : onClose())}>
      <DialogContent className="sm:max-w-md">
        <div className="grid justify-items-center gap-3 pt-2 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-warning-soft text-warning">
            <CalendarClock className="size-6" aria-hidden />
          </span>
          <DialogHeader className="items-center gap-1.5">
            <DialogTitle className="text-lg font-semibold">
              {first ? "No season has started yet" : "No season is open"}
            </DialogTitle>
            <DialogDescription>
              {refused ? "Nothing was saved. " : ""}
              {first
                ? "All work is recorded in a season, and the first one has not been started."
                : `${ended ?? "The last season ended"}, and the next one has not been started.`}{" "}
              Ask an owner or admin to start it, then try again.
            </DialogDescription>
          </DialogHeader>
        </div>
        <div className="mt-2 grid gap-2">
          <Button onClick={onClose}>Got it</Button>
          <Button variant="ghost" render={<Link href="/seasons" />} nativeButton={false} onClick={onClose}>
            View seasons
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Wraps controls that add or change season work. With a season open they work as usual; with
 * none, a click opens the start-season dialog first and then carries on with what was clicked.
 */
export function NeedsSeason({ children }: { children: React.ReactNode }) {
  const gate = useSeasonGate();

  if (!gate) return children;

  return (
    <span className="contents" onClickCapture={gate.intercept}>
      {children}
    </span>
  );
}

/**
 * For handlers that open a form for season work (row menus, command menu): call it with what the
 * handler does. With a season open that runs at once; with none, it asks for one first and runs
 * once the season has started.
 */
export function useSeasonAction(): (run: () => void) => void {
  const gate = useSeasonGate();

  return useCallback(
    (run: () => void) => {
      if (gate?.blocked()) gate.prompt(run);
      else run();
    },
    [gate],
  );
}
