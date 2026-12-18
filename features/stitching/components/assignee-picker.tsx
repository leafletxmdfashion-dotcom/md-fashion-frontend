"use client";

import { Check, ChevronDown, Search, User, Users } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { selectTriggerClassName } from "@/components/ui/select";
import { CATEGORY_LABEL, karigarCode } from "@/features/production/lib/format";
import type { KarigarOption } from "@/features/production/types/production.types";
import { cn } from "@/lib/utils";

import type { Team } from "../types/stitching.types";

/**
 * Who work goes to: "team:<id>" (a saved team), "karigar:<id>" (one person on their own) or
 * "group:<id>,<id>" (workers chosen for this work only, ids sorted); "" = nobody yet.
 */
export type Assignee = "" | `team:${string}` | `karigar:${string}` | `group:${string}`;

/** The people picked one by one (not through a saved team). */
export const pickedIds = (value: Assignee): string[] =>
  value.startsWith("karigar:")
    ? [value.slice("karigar:".length)]
    : value.startsWith("group:")
      ? value.slice("group:".length).split(",")
      : [];

const fromIds = (ids: string[]): Assignee =>
  ids.length === 0 ? "" : ids.length === 1 ? `karigar:${ids[0]!}` : `group:${[...ids].sort().join(",")}`;

type Tab = "team" | "person";

interface Option {
  value: Assignee;
  name: string;
  detail: string;
  /** Lower-case text the search matches: name, code and (teams) member names. */
  haystack: string;
}

const teamOption = (team: Team): Option => ({
  value: `team:${team.id}`,
  name: team.name,
  detail: `${team.code} · ${team.members.length} member${team.members.length === 1 ? "" : "s"}${
    team.members.length > 0 ? `: ${team.members.map((member) => member.name).join(", ")}` : ""
  }`,
  haystack: [team.name, team.code, ...team.members.map((member) => member.name)].join(" ").toLowerCase(),
});

const personOption = (person: KarigarOption): Option => ({
  value: `karigar:${person.id}`,
  name: person.name,
  detail: `${karigarCode(person.number)} · ${CATEGORY_LABEL[person.category]}`,
  haystack: [person.name, karigarCode(person.number), CATEGORY_LABEL[person.category]].join(" ").toLowerCase(),
});

/**
 * Pick a team or one person, with a Teams | People switch and a search. Used for Issue to Jogadi
 * and for packing. Choices already used elsewhere in the form (`taken`) are left out.
 */
export function AssigneePicker({
  id,
  value,
  onChange,
  teams,
  people,
  taken = [],
  multiple = false,
  invalid,
  loading,
  teamsHref,
  personLabel = "Karigar",
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: Assignee;
  onChange: (value: Assignee) => void;
  teams: Team[];
  /** Active people, in the order to show them. */
  people: KarigarOption[];
  taken?: readonly Assignee[];
  /** Several people may be ticked: they share this one piece of work, without making a team. */
  multiple?: boolean;
  invalid?: boolean;
  loading?: boolean;
  /** Where to make a team when there is none. */
  teamsHref: string;
  /** What one person is called here ("Karigar", "Person"). */
  personLabel?: string;
  "aria-label"?: string;
}) {
  const listId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>(value && !value.startsWith("team:") ? "person" : "team");
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);

  const options = useMemo(() => {
    const free = (option: Option) => option.value === value || !taken.includes(option.value);

    return {
      team: teams.map(teamOption).filter(free),
      // Ticking several: a person may also be in another assignment, so nobody is left out.
      person: people.map(personOption).filter((option) => multiple || free(option)),
    };
  }, [teams, people, taken, value, multiple]);
  const picked = pickedIds(value);
  const isChosen = (option: Option) =>
    option.value === value || (multiple && picked.includes(option.value.slice("karigar:".length)));

  const needle = search.trim().toLowerCase();
  const shown = needle ? options[tab].filter((option) => option.haystack.includes(needle)) : options[tab];
  const selected: Pick<Option, "value" | "name"> | undefined = value.startsWith("group:")
    ? {
        value,
        name: people
          .filter((person) => picked.includes(person.id))
          .map((person) => person.name)
          .join(", "),
      }
    : [...options.team, ...options.person].find((option) => option.value === value);
  const cursor = Math.min(active, Math.max(shown.length - 1, 0));
  const plural = personLabel === "Person" ? "People" : `${personLabel}s`;

  const choose = (next: Assignee) => {
    if (multiple && next.startsWith("karigar:")) {
      // Tick or untick; the list stays open for the next person.
      const id = next.slice("karigar:".length);

      onChange(fromIds(picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id]));

      return;
    }

    onChange(next);
    setOpen(false);
    setSearch("");
  };

  const switchTab = (next: Tab) => {
    setTab(next);
    setActive(0);
    searchRef.current?.focus();
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);

        if (next) {
          setActive(0);
          // No teams yet: open on people, where there is something to pick.
          if (!value && options.team.length === 0 && options.person.length > 0) setTab("person");
          setTimeout(() => searchRef.current?.focus(), 0);
        } else setSearch("");
      }}
    >
      <PopoverTrigger
        render={
          <button
            id={id}
            type="button"
            aria-label={ariaLabel}
            data-invalid={invalid || undefined}
            className={cn(
              selectTriggerClassName,
              "w-full",
              invalid && "border-destructive ring-3 ring-destructive/20",
              !selected && "text-muted-foreground",
            )}
          />
        }
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected ? (
            !selected.value.startsWith("karigar:") ? (
              <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <User className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            )
          ) : null}
          <span className="truncate">
            {selected?.name ??
              (loading
                ? "Loading…"
                : multiple
                  ? "Choose a saved team or workers"
                  : `Choose a team or ${personLabel.toLowerCase()}`)}
          </span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--anchor-width) min-w-80 gap-0 p-0">
        <div className="border-b p-2">
          <SegmentedControl
            aria-label="Team or one person"
            fill
            value={tab}
            onValueChange={switchTab}
            // Short labels, no icons: two equal halves must fit a narrow popover on a phone.
            options={[
              { value: "team", label: `Teams (${options.team.length})` },
              {
                value: "person",
                label: multiple
                  ? `Workers (${picked.length > 0 ? `${picked.length} chosen` : options.person.length})`
                  : `${plural} (${options.person.length})`,
              },
            ]}
          />
        </div>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            ref={searchRef}
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={shown[cursor] ? `${listId}-${cursor}` : undefined}
            aria-label={tab === "team" ? "Search teams" : `Search ${plural.toLowerCase()}`}
            placeholder={tab === "team" ? "Search team, code or member…" : "Search name or code…"}
            className="h-10 w-full bg-transparent text-sm outline-none"
            value={search}
            maxLength={60}
            onChange={(event) => {
              setSearch(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const step = event.key === "ArrowDown" ? 1 : -1;
                setActive((cursor + step + shown.length) % Math.max(shown.length, 1));
              } else if (event.key === "Enter") {
                event.preventDefault();
                if (shown[cursor]) choose(shown[cursor].value);
              }
            }}
          />
        </div>
        <ul
          id={listId}
          role="listbox"
          aria-label={tab === "team" ? "Teams" : plural}
          aria-multiselectable={multiple && tab === "person" ? true : undefined}
          className="max-h-72 overflow-y-auto p-1"
        >
          {shown.length === 0 ? (
            <li className="px-2 py-6 text-center text-[13px] text-muted-foreground">
              {needle ? (
                "Nothing matches."
              ) : tab === "team" ? (
                <>
                  No active teams.{" "}
                  <Link href={teamsHref} className="text-link hover:underline">
                    Make one
                  </Link>{" "}
                  or pick one {personLabel.toLowerCase()}.
                </>
              ) : (
                `No active ${plural.toLowerCase()}.`
              )}
            </li>
          ) : (
            shown.map((option, index) => (
              <li
                key={option.value}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={isChosen(option)}
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-[13px]",
                  index === cursor && "bg-accent",
                )}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option.value)}
              >
                <Check
                  className={cn("mt-0.5 size-4 shrink-0", isChosen(option) ? "opacity-100" : "opacity-0")}
                  aria-hidden
                />
                <span className="grid min-w-0">
                  <span className="truncate font-medium">{option.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{option.detail}</span>
                </span>
              </li>
            ))
          )}
        </ul>
        {multiple && tab === "person" ? (
          // Ticking keeps the list open, so it needs a way to say "that is everyone".
          <div className="flex items-center justify-between gap-3 border-t bg-surface-subtle px-3 py-2">
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {picked.length === 0
                ? "Tick everyone who does this work"
                : `${picked.length} ${picked.length === 1 ? "worker" : "workers"} chosen`}
            </p>
            <Button type="button" size="sm" onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
