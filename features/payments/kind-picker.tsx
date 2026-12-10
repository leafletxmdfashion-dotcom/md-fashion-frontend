"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Loader2, Plus, Search } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { selectTriggerClassName } from "@/components/ui/select";
import { nameKey } from "@/features/production/lib/form-model";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import { ENTRY_TYPES, useCreateMoneyKind, useMoneyKinds, type ManualType, type MoneyKind } from "./payments.api";

/** A built-in type ("PAYMENT") or one of the business's own kinds ("kind:<id>"). */
export type KindChoice = ManualType | `kind:${string}`;

export interface KindSpec {
  label: string;
  hint: string;
  sign: 1 | -1;
  movesMoney: boolean;
  categories: string[];
}

const BUILT_IN = Object.keys(ENTRY_TYPES) as ManualType[];

const MONEY_TYPES: readonly ManualType[] = ["PAYMENT", "ADVANCE", "RECOVERY"];

/** What a choice means: its label, which way it moves the balance, and whether cash changes hands. */
export function kindSpec(choice: KindChoice, kinds: readonly MoneyKind[]): KindSpec | null {
  if (!choice.startsWith("kind:")) {
    const type = choice as ManualType;

    return { ...ENTRY_TYPES[type], movesMoney: MONEY_TYPES.includes(type) };
  }

  const kind = kinds.find((item) => `kind:${item.id}` === choice);

  return kind
    ? {
        label: kind.name,
        hint: kind.sign > 0 ? "Adds to what we owe them" : "Takes from what we owe them",
        sign: kind.sign,
        movesMoney: kind.movesMoney,
        categories: [],
      }
    : null;
}

const signText = (sign: 1 | -1) => (
  <span className={sign > 0 ? "text-success" : "text-destructive"}>
    {sign > 0 ? "+ adds to balance" : "− takes from balance"}
  </span>
);

/** "What is it?": the built-in kinds, the business's own kinds, and "+ Add" for a new one. */
export function KindPicker({
  id,
  value,
  onChange,
  canAdd,
}: {
  id: string;
  value: KindChoice;
  onChange: (choice: KindChoice) => void;
  /** May add new kinds (payments.manage). */
  canAdd: boolean;
}) {
  const kinds = useMoneyKinds();
  const create = useCreateMoneyKind();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState<{ sign: "1" | "-1"; movesMoney: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const custom = kinds.data ?? [];
  const options = [
    ...BUILT_IN.map((type) => ({
      choice: type as KindChoice,
      label: ENTRY_TYPES[type].label,
      sign: ENTRY_TYPES[type].sign,
    })),
    ...custom.map((kind) => ({ choice: `kind:${kind.id}` as KindChoice, label: kind.name, sign: kind.sign })),
  ];
  const needle = nameKey(search);
  const shown = needle ? options.filter((option) => nameKey(option.label).includes(needle)) : options;
  const exact = needle ? options.find((option) => nameKey(option.label) === needle) : undefined;
  const selected = options.find((option) => option.choice === value);

  const close = () => {
    setOpen(false);
    setSearch("");
    setAdding(null);
    setError(null);
  };

  const choose = (choice: KindChoice) => {
    onChange(choice);
    close();
  };

  const add = async () => {
    if (!adding) return;

    setError(null);

    try {
      const kind = await create.mutateAsync({
        name: search.trim(),
        sign: adding.sign === "1" ? 1 : -1,
        movesMoney: adding.movesMoney,
      });

      // Into the cached list now, so the form knows the new kind before the list reloads.
      queryClient.setQueryData<MoneyKind[]>(["payments", "kinds"], (old = []) => [...old, kind]);
      choose(`kind:${kind.id}`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not add it.");
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setOpen(true);
          setTimeout(() => searchRef.current?.focus(), 0);
        } else close();
      }}
    >
      <PopoverTrigger render={<button id={id} type="button" className={cn(selectTriggerClassName, "w-full")} />}>
        <span className="truncate">{selected?.label ?? "Choose what this is"}</span>
        <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--anchor-width) min-w-72 gap-0 p-0">
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            ref={searchRef}
            aria-label="Search kinds"
            placeholder={canAdd ? "Search or type a new kind…" : "Search…"}
            className="h-10 w-full bg-transparent text-sm outline-none"
            value={search}
            maxLength={40}
            onChange={(e) => {
              setSearch(e.target.value);
              setAdding(null);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;

              e.preventDefault();

              if (exact) choose(exact.choice);
              else if (canAdd && search.trim().length >= 2) setAdding({ sign: "-1", movesMoney: false });
            }}
          />
        </div>
        <ul role="listbox" aria-label="Kinds of entry" className="max-h-64 overflow-y-auto p-1">
          {shown.length === 0 ? (
            <li className="px-2 py-1.5 text-[13px] text-muted-foreground">No kind matches.</li>
          ) : (
            shown.map((option) => (
              <li key={option.choice} role="option" aria-selected={option.choice === value}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-accent"
                  onClick={() => choose(option.choice)}
                >
                  <Check
                    className={cn("size-4 shrink-0", option.choice === value ? "opacity-100" : "opacity-0")}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate font-medium">{option.label}</span>
                  <span className="shrink-0 text-xs">{signText(option.sign)}</span>
                </button>
              </li>
            ))
          )}
        </ul>
        {canAdd && search.trim().length >= 2 && !exact ? (
          <div className="border-t p-1">
            {adding ? (
              <div className="grid gap-3 p-2">
                <p className="text-[13px] font-medium">New kind: {search.trim()}</p>
                <SegmentedControl
                  aria-label="Which way it moves the balance"
                  fill
                  value={adding.sign}
                  onValueChange={(sign) => setAdding({ ...adding, sign })}
                  options={[
                    { value: "1", label: "Adds to balance (+)" },
                    { value: "-1", label: "Takes from balance (−)" },
                  ]}
                />
                <p className="text-xs text-muted-foreground">
                  {adding.sign === "1"
                    ? "We owe them more, e.g. bonus, overtime."
                    : "We owe them less or they owe us, e.g. fine, deduction."}{" "}
                  This cannot be changed later.
                </p>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id={`${id}-moves-money`}
                    checked={adding.movesMoney}
                    onCheckedChange={(checked) => setAdding({ ...adding, movesMoney: checked === true })}
                  />
                  <Label htmlFor={`${id}-moves-money`} className="text-[13px] font-normal">
                    Cash or bank changes hands (ask &quot;Paid by&quot;)
                  </Label>
                </div>
                {error ? <p className="text-xs text-destructive">{error}</p> : null}
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(null)}>
                    Cancel
                  </Button>
                  <Button type="button" size="sm" disabled={create.isPending} onClick={() => void add()}>
                    {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                    Add kind
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium text-link hover:bg-accent"
                onClick={() => setAdding({ sign: "-1", movesMoney: false })}
              >
                <Plus className="size-4" aria-hidden />
                Add &quot;{search.trim()}&quot; as a new kind
              </button>
            )}
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
