"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";

const OPTIONS = [
  { value: "", label: "Current" },
  { value: "1", label: "With deleted" },
];

/** The view switch of a list whose deleted rows are hidden until asked for. Goes in `toolbarStart`. */
export function DeletedView({
  state,
}: {
  state: { filters: Record<string, string | undefined>; setFilters: (next: Record<string, string>) => void };
}) {
  return (
    <SegmentedControl
      aria-label="Show"
      value={state.filters.deleted === "1" ? "1" : ""}
      options={OPTIONS}
      onValueChange={(deleted) => state.setFilters({ deleted })}
    />
  );
}
