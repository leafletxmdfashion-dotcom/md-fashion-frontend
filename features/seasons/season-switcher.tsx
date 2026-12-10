"use client";

import { ArrowLeft, CalendarPlus, ChartNoAxesColumn, Check, ChevronDown, Clock, FolderClock, Layers, Lock } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate } from "@/features/fabric/lib/format";
import { cn } from "@/lib/utils";

import { seasonSlug, useSeason } from "./season-context";
import { useSeasonGate } from "./season-gate";
import { Pill } from "./season-ui";

/** Top-bar menu to look at another season; the page stays the same. Hidden until a season exists. */
export function SeasonSwitcher() {
  const view = useSeason();

  if (!view || view.seasons.length === 0) return null;

  const { season, current, archive, all, choose } = view;
  const ended = view.seasons.filter((item) => item.status === "CLOSED");
  const label = all ? "All seasons" : (season?.name ?? "Season");
  const chosen = (id: string) => season?.id === id && !all;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            aria-label={`Season shown: ${label}. Change season`}
            className="max-w-64 gap-2 sm:max-w-80"
          />
        }
      >
        <span className="hidden text-muted-foreground sm:inline">Show season</span>
        <span className="truncate font-semibold">{label}</span>
        {all ? null : archive ? (
          <Pill>
            <Lock aria-hidden />
            Ended
          </Pill>
        ) : (
          <Pill tone="success" dot>
            Open
          </Pill>
        )}
        <ChevronDown aria-hidden className="opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {current ? (
          <DropdownMenuGroup>
            <DropdownMenuLabel>Open season</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() => choose(null)}
              className={cn(chosen(current.id) && "bg-primary-soft font-semibold text-link")}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">{current.name}</span>
                <span className="block text-xs font-normal text-muted-foreground">
                  Since {formatDate(current.startDate)}
                </span>
              </span>
              <Pill tone="success">Open</Pill>
              {chosen(current.id) ? <Check aria-hidden /> : null}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ) : null}
        {ended.length > 0 ? (
          <DropdownMenuGroup>
            <DropdownMenuLabel>Past seasons</DropdownMenuLabel>
            {ended.slice(0, 6).map((item) => (
              <DropdownMenuItem
                key={item.id}
                onClick={() => choose(seasonSlug(item))}
                className={cn(chosen(item.id) && "bg-primary-soft font-semibold text-link")}
              >
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                <span className="text-xs font-normal text-muted-foreground">Ended</span>
                {chosen(item.id) ? <Check aria-hidden /> : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => choose("all")} className={cn(all && "bg-primary-soft font-semibold text-link")}>
          <Layers aria-hidden className="text-muted-foreground" />
          <span className="flex-1">All seasons</span>
          {all ? <Check aria-hidden /> : null}
        </DropdownMenuItem>
        {season && !all ? (
          <DropdownMenuItem render={<Link href={`/seasons/${season.id}`} />}>
            <ChartNoAxesColumn aria-hidden className="text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate">Summary of {season.name}</span>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem render={<Link href="/seasons" />}>
          <FolderClock aria-hidden className="text-muted-foreground" />
          Manage seasons
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** "No season is open" strip: nothing new can be posted until the next season starts. */
export function NoSeasonBanner({ action, first = false }: { action?: React.ReactNode; first?: boolean }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-[13px]"
    >
      <Clock className="size-4 shrink-0 text-warning" aria-hidden />
      <p className="min-w-0 flex-1">
        {first ? (
          <>
            <span className="font-semibold">No season has started yet.</span> Work is recorded in a season: start the
            first one to begin adding work.
          </>
        ) : (
          <>
            <span className="font-semibold">No season is open.</span> Nothing new can be posted until the next season
            starts.
          </>
        )}
      </p>
      {action}
    </div>
  );
}

/**
 * Under the top bar on every page but Seasons: a dark strip while a past season is shown (it is
 * read-only), or a warning strip while no season is open.
 */
export function SeasonBanner() {
  const view = useSeason();
  const pathname = usePathname();
  const { data: user } = useCurrentUser();
  const gate = useSeasonGate();

  // The Seasons page says all of this itself.
  if (!view || pathname === "/seasons") return null;

  if (gate?.closed) {
    const first = view.seasons.length === 0;

    return (
      <NoSeasonBanner
        first={first}
        action={
          hasPermission(user, "seasons.manage") ? (
            <Button size="sm" onClick={() => gate.prompt()}>
              <CalendarPlus aria-hidden />
              {first ? "Start first season" : "Start season"}
            </Button>
          ) : (
            <Button size="sm" variant="outline" render={<Link href="/seasons" />} nativeButton={false}>
              Seasons
            </Button>
          )
        }
      />
    );
  }

  if (!view.season) return null;

  const { season, current, choose } = view;

  if (!view.archive) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-primary px-4 py-3 text-[13px] text-primary-foreground"
    >
      <Lock className="size-4 shrink-0 opacity-80" aria-hidden />
      <p className="min-w-0 flex-1">
        You are viewing <span className="font-semibold">{season.name}</span> · ended {formatDate(season.endDate!)}. This
        season is read-only; add and edit buttons are hidden.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          render={<Link href={`/seasons/${season.id}`} />}
          nativeButton={false}
          className="border-primary-foreground/30 bg-transparent text-primary-foreground shadow-none hover:bg-primary-foreground/10 hover:text-primary-foreground focus-visible:ring-primary-foreground/40"
        >
          <ChartNoAxesColumn aria-hidden />
          Season summary
        </Button>
        {current ? (
          <Button
            size="sm"
            onClick={() => choose(null)}
            className="bg-primary-foreground text-primary hover:bg-primary-foreground/90 focus-visible:ring-primary-foreground/40"
          >
            <ArrowLeft aria-hidden />
            Back to {current.name}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
