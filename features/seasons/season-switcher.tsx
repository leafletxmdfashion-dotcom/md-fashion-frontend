"use client";

import { Check, ChevronDown, FolderClock, History, Layers, Lock } from "lucide-react";
import Link from "next/link";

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
import { formatDate } from "@/features/fabric/lib/format";
import { cn } from "@/lib/utils";

import { seasonSlug, useSeason } from "./season-context";

/** Top-bar menu to look at another season; the page stays the same. Hidden until a season exists. */
export function SeasonSwitcher() {
  const view = useSeason();

  if (!view || view.seasons.length === 0) return null;

  const { season, current, archive, all, choose } = view;
  const ended = view.seasons.filter((item) => item.status === "CLOSED");
  const label = all ? "All seasons" : (season?.name ?? "Season");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            aria-label={`Season shown: ${label}. Change season`}
            className={cn(
              "max-w-48 gap-1.5",
              archive && "border-warning/50 bg-warning-soft text-warning hover:bg-warning-soft hover:text-warning",
            )}
          />
        }
      >
        {archive ? (
          <Lock aria-hidden />
        ) : all ? (
          <Layers aria-hidden />
        ) : (
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-success" />
        )}
        <span className="truncate">{label}</span>
        <ChevronDown aria-hidden className="opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Show season</DropdownMenuLabel>
          {current ? (
            <DropdownMenuItem onClick={() => choose(null)}>
              <span aria-hidden className="size-2 shrink-0 rounded-full bg-success" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{current.name}</span>
                <span className="block text-xs text-muted-foreground">Current · since {formatDate(current.startDate)}</span>
              </span>
              {season?.id === current.id && !all ? <Check aria-hidden /> : null}
            </DropdownMenuItem>
          ) : null}
          {ended.slice(0, 6).map((item) => (
            <DropdownMenuItem key={item.id} onClick={() => choose(seasonSlug(item))}>
              <History aria-hidden className="text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{item.name}</span>
                <span className="block text-xs text-muted-foreground">
                  Ended {formatDate(item.endDate!)} · read-only
                </span>
              </span>
              {season?.id === item.id && !all ? <Check aria-hidden /> : null}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onClick={() => choose("all")}>
            <Layers aria-hidden className="text-muted-foreground" />
            <span className="flex-1">All seasons</span>
            {all ? <Check aria-hidden /> : null}
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/seasons" />}>
          <FolderClock aria-hidden className="text-muted-foreground" />
          Seasons page
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Under the top bar while a past season is shown: it is read-only, and the way back. */
export function SeasonBanner() {
  const view = useSeason();

  if (!view?.archive || !view.season) return null;

  const { season, current, choose } = view;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-warning/40 bg-warning-soft px-4 py-2.5 text-[13px]"
    >
      <Lock className="size-4 shrink-0 text-warning" aria-hidden />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">Viewing {season.name}</span>
        <span className="text-muted-foreground">
          {" "}
          · {formatDate(season.startDate)} – {formatDate(season.endDate!)} · ended, read-only
        </span>
      </p>
      {current ? (
        <Button size="sm" variant="outline" className="bg-card" onClick={() => choose(null)}>
          Back to {current.name}
        </Button>
      ) : (
        <span className="text-xs text-muted-foreground">No season is open now.</span>
      )}
    </div>
  );
}
