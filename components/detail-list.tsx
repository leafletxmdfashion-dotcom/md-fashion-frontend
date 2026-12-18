import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/** Headline figures at the top of a detail sheet, side by side. */
export function DetailStats({ items }: { items: { label: string; value: React.ReactNode; tone?: "muted" }[] }) {
  return (
    <dl
      className="grid divide-x rounded-lg border bg-muted/30"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => (
        <div key={item.label} className="grid content-start gap-1 px-3 py-3 sm:px-4">
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd
            className={cn(
              "text-sm font-semibold wrap-break-word tabular-nums sm:text-base",
              item.tone === "muted" && "text-muted-foreground line-through",
            )}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A titled group of label/value rows in a detail sheet. */
export function DetailSection({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section aria-label={title} className={cn("grid gap-2", className)}>
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Label/value rows: boxed in a sheet, flush inside a Panel (whose card is the box already). */
export function DetailList({ children }: { children: React.ReactNode }) {
  return (
    <dl className="@container grid divide-y rounded-lg border text-[13px] in-data-[slot=panel-body]:-my-2.5 in-data-[slot=panel-body]:rounded-none in-data-[slot=panel-body]:border-0">
      {children}
    </dl>
  );
}

/** Label beside value; the label column shrinks with the space (a narrow side panel or a phone). */
export function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 px-4 py-2.5 in-data-[slot=panel-body]:px-0 @md:grid-cols-[10rem_minmax(0,1fr)]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children ?? <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

/** Fields in a responsive grid, label above value: for a record's main facts in a wide card. */
export function DetailFields({ children }: { children: React.ReactNode }) {
  return <dl className="grid gap-x-6 gap-y-5 text-[13px] sm:grid-cols-2 xl:grid-cols-3">{children}</dl>;
}

export function DetailField({
  label,
  wide = false,
  children,
}: {
  label: string;
  /** Takes the whole row (notes, long text). */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("grid min-w-0 content-start gap-1", wide && "sm:col-span-full")}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 font-medium break-words">
        {children ?? <span className="font-normal text-muted-foreground">—</span>}
      </dd>
    </div>
  );
}

/**
 * A record’s main facts as a grid of small cards, each with an icon, label and value: easier to
 * scan than a long label/value list when the page body is wide.
 */
export function InfoCards({ children }: { children: React.ReactNode }) {
  // Columns follow the card the grid sits in, not the screen: a page with a side panel has less room.
  return (
    <div className="@container">
      <div className="grid gap-3 @md:grid-cols-2 @2xl:grid-cols-3 @5xl:grid-cols-4">{children}</div>
    </div>
  );
}

export function InfoCard({
  icon: Icon,
  label,
  hint,
  wide = false,
  children,
}: {
  icon: LucideIcon;
  label: string;
  /** A second, quieter line under the value (a code, a unit, where it came from). */
  hint?: React.ReactNode;
  /** Takes the whole row (notes, long text). */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-start gap-3 rounded-lg border bg-surface-subtle/50 p-3.5",
        wide && "col-span-full",
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-card text-muted-foreground shadow-xs">
        <Icon aria-hidden className="size-4" />
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className="min-w-0 text-sm font-medium break-words">
          {children ?? <span className="font-normal text-muted-foreground">—</span>}
        </div>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
    </div>
  );
}
