"use client";

import { StatusChip } from "@/components/status-chip";

import { useSeason } from "./season-context";

/**
 * Marks a row dated before the open season that the list carried in because its work is still
 * open (an issue still with Jogadi, a bill still pending, open rework, a lot not completed).
 */
export function CarriedChip({ date }: { date: string }) {
  const view = useSeason();

  if (!view?.range || view.archive || date >= view.range.from) return null;

  return (
    <StatusChip tone="info" className="mt-1">
      Carried in
    </StatusChip>
  );
}
