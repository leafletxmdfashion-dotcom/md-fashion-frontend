"use client";

import { Plus } from "lucide-react";
import { useState } from "react";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { cn } from "@/lib/utils";

import { formatQty } from "../lib/format";
import type { FabricOption } from "../types/fabric.types";

/** Same comparison the API uses for fabric names: case ignored, runs of spaces count as one. */
const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Type-to-search fabric picker by name. Empty value = none selected. With `onCreate`, a name
 * not in the list offers "Receive new fabric", like adding a new item in the cutting form.
 */
export function FabricCombobox({
  id,
  fabrics,
  value,
  onChange,
  onCreate,
  placeholder = "Search fabric…",
  clearable = false,
  invalid,
  className,
  "aria-label": ariaLabel,
}: {
  id?: string;
  fabrics: FabricOption[];
  value: string;
  onChange: (fabricId: string) => void;
  /** Called with the typed name to receive a fabric that is not in the list yet. */
  onCreate?: (name: string) => void;
  placeholder?: string;
  clearable?: boolean;
  invalid?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const selected = fabrics.find((fabric) => fabric.id === value) ?? null;
  const [typed, setTyped] = useState("");
  const newName = Boolean(
    onCreate && typed.trim() && !fabrics.some((fabric) => nameKey(fabric.name) === nameKey(typed)),
  );

  return (
    <Combobox
      items={fabrics}
      value={selected}
      onValueChange={(fabric) => onChange(fabric?.id ?? "")}
      onInputValueChange={(text) => setTyped(text)}
      itemToStringLabel={(fabric) => fabric.name}
      isItemEqualToValue={(a, b) => a.id === b.id}
    >
      <ComboboxInput
        id={id}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        showClear={clearable && Boolean(selected)}
        className={cn("h-9", className)}
      />
      <ComboboxContent>
        <ComboboxEmpty>{newName ? "Not in the list yet." : "No fabric found."}</ComboboxEmpty>
        <ComboboxList>
          {(fabric: FabricOption) => (
            <ComboboxItem key={fabric.id} value={fabric}>
              <span className="min-w-0 flex-1 truncate">{fabric.name}</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {formatQty(fabric.balance, fabric.unit)}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
        {newName ? (
          <div className="border-t p-1">
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium text-link hover:bg-accent"
              onClick={() => onCreate?.(typed.trim().replace(/\s+/g, " "))}
            >
              <Plus className="size-4" aria-hidden />
              Receive new fabric &quot;{typed.trim()}&quot;
            </button>
          </div>
        ) : null}
      </ComboboxContent>
    </Combobox>
  );
}
