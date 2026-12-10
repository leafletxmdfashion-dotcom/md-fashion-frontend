"use client";

import { Check, ChevronDown, Search, User, Users } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { selectTriggerClassName } from "@/components/ui/select";
import { CATEGORY_LABEL, karigarCode } from "@/features/production/lib/format";
import type { KarigarOption } from "@/features/production/types/production.types";
import { cn } from "@/lib/utils";

import type { Team } from "../types/stitching.types";

/** Who work goes to: "team:<id>" (a team) or "karigar:<id>" (one person on their own); "" = nobody yet. */
export type Assignee = "" | `team:${string}` | `karigar:${string}`;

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
  const [tab, setTab] = useState<Tab>(value.startsWith("karigar:") ? "person" : "team");
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);

  const options = useMemo(() => {
    const free = (option: Option) => option.value === value || !taken.includes(option.value);

    return {
      team: teams.map(teamOption).filter(free),
      person: people.map(personOption).filter(free),
    };
  }, [teams, people, taken, value]);

  const needle = search.trim().toLowerCase();
  const shown = needle ? options[tab].filter((option) => option.haystack.includes(needle)) : options[tab];
  const selected = [...options.team, ...options.person].find((option) => option.value === value);
  const cursor = Math.min(active, Math.max(shown.length - 1, 0));
  const plural = personLabel === "Person" ? "People" : `${personLabel}s`;

  const choose = (next: Assignee) => {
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
            selected.value.startsWith("team:") ? (
              <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : (
              <User className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            )
          ) : null}
          <span className="truncate">
            {selected?.name ?? (loading ? "Loading…" : `Choose a team or ${personLabel.toLowerCase()}`)}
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
            options={[
              { value: "team", label: `Teams (${options.team.length})`, icon: Users },
              { value: "person", label: `${plural} (${options.person.length})`, icon: User },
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
                aria-selected={option.value === value}
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-[13px]",
                  index === cursor && "bg-accent",
                )}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option.value)}
              >
                <Check
                  className={cn("mt-0.5 size-4 shrink-0", option.value === value ? "opacity-100" : "opacity-0")}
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
      </PopoverContent>
    </Popover>
  );
}
