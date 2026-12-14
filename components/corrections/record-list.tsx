import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { formatDateTime } from "@/lib/dates";

import type { RecordRef } from "./corrections.api";

/** Entries named in a dialog, each a link that opens it. */
export function RecordList({ records, reasons }: { records: RecordRef[]; reasons?: Map<string, string> }) {
  return (
    <ul className="grid max-h-64 gap-1 overflow-y-auto rounded-md border p-1">
      {records.map((record) => (
        <li key={`${record.kind}:${record.id}`}>
          <Link
            href={record.href}
            className="flex items-start justify-between gap-3 rounded-sm px-2.5 py-2 text-[13px] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="min-w-0">
              <span className="block font-medium">{record.label}</span>
              <span className="block text-xs text-muted-foreground">{formatDateTime(record.postedAt)}</span>
              {reasons?.get(`${record.kind}:${record.id}`) ? (
                <span className="mt-0.5 block text-xs text-destructive">
                  {reasons.get(`${record.kind}:${record.id}`)}
                </span>
              ) : null}
            </span>
            <ArrowUpRight aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Plain-sentence consequences ("Patta cloth stock 170 → 70 kg"). */
export function EffectList({ effects }: { effects: string[] }) {
  if (!effects.length) return null;

  return (
    <ul className="grid list-disc gap-1 pl-5 text-[13px]">
      {effects.map((effect, index) => (
        <li key={`${index}-${effect}`}>{effect}</li>
      ))}
    </ul>
  );
}
