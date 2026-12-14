import type { ReactNode } from "react";

import { formatQty } from "@/features/fabric/lib/format";
import { cn } from "@/lib/utils";

import type { SeasonFigures } from "./seasons.api";

// Small building blocks shared by the Seasons and Cutting pay pages, so both read as one system:
// rounded status pills, soft metric tiles, and numbered section headings.

const PILL_TONES = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
  danger: "bg-destructive-soft text-destructive",
  neutral: "bg-muted text-muted-foreground",
} as const;

export type PillTone = keyof typeof PILL_TONES;

/** Rounded status label; `dot` adds a leading dot (used for the open season). */
export function Pill({
  tone = "neutral",
  dot,
  className,
  children,
}: {
  tone?: PillTone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-semibold whitespace-nowrap [&_svg]:size-3",
        PILL_TONES[tone],
        className,
      )}
    >
      {dot ? <span aria-hidden className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

export interface MetricItem {
  label: string;
  value: ReactNode;
  /** Small text after the value, e.g. a unit. */
  unit?: string;
  hint?: ReactNode;
  tone?: "default" | "success" | "warning" | "danger";
  /** The one figure the block is about: shown on the dark primary surface. */
  emphasis?: boolean;
}

const VALUE_TONE = {
  default: "",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
} as const;

/** Key figures as soft tiles: two across on phones, up to four on wide screens. */
export function Metrics({ items, className }: { items: (MetricItem | null | false)[]; className?: string }) {
  const shown = items.filter((item): item is MetricItem => Boolean(item));

  return (
    <dl
      className={cn(
        "grid grid-cols-2 gap-3",
        shown.length >= 4 ? "lg:grid-cols-4" : shown.length === 3 ? "lg:grid-cols-3" : "",
        className,
      )}
    >
      {shown.map((item, index) => (
        <div
          key={item.label}
          className={cn(
            "flex min-w-0 flex-col gap-1 rounded-lg px-4 py-3.5",
            // An odd count on two columns: the first tile takes the full row, so none is left alone.
            index === 0 && shown.length % 2 === 1 && "col-span-2 lg:col-span-1",
            item.emphasis ? "border border-primary bg-primary text-primary-foreground shadow-xs" : "border bg-card shadow-xs",
          )}
        >
          <dt className={cn("text-[13px]", item.emphasis ? "text-primary-foreground/75" : "text-muted-foreground")}>
            {item.label}
          </dt>
          <dd
            className={cn(
              "truncate text-xl leading-tight font-bold tracking-tight tabular-nums sm:text-2xl",
              !item.emphasis && VALUE_TONE[item.tone ?? "default"],
            )}
          >
            {item.value}
            {item.unit ? (
              <span
                className={cn(
                  "ml-1 text-sm font-medium",
                  item.emphasis ? "text-primary-foreground/75" : "text-muted-foreground",
                )}
              >
                {item.unit}
              </span>
            ) : null}
          </dd>
          {item.hint ? (
            <dd className={cn("text-xs", item.emphasis ? "text-primary-foreground/75" : "text-muted-foreground")}>
              {item.hint}
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

/** A white card with a title row (and an optional action) over its body. */
export function Panel({
  id,
  title,
  description,
  action,
  className,
  children,
}: {
  id: string;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={cn("min-w-0 scroll-mt-24 rounded-xl border bg-card shadow-xs", className)}
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-[15px] font-semibold">
            {title}
          </h2>
          {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
      </header>
      <div data-slot="panel-body" className="grid gap-5 p-4 sm:p-5">
        {children}
      </div>
    </section>
  );
}

const OP_WORD = { "+": "plus", "−": "minus" } as const;

/** Opening + earned − kharcha (± other) = Nikla, as a row of terms so the sum can be checked by eye. */
export function Equation({
  terms,
  result,
}: {
  terms: { op?: "+" | "−"; label: string; value: string }[];
  result: { label: string; value: string; hint?: string };
}) {
  return (
    <div className="flex flex-wrap items-stretch gap-2 text-[13px]">
      {terms.map((term) => (
        <div key={term.label} className="flex min-w-0 flex-1 basis-36 items-center gap-2">
          {term.op ? (
            <span aria-hidden className="w-3 shrink-0 text-center text-base font-semibold text-muted-foreground">
              {term.op}
            </span>
          ) : null}
          <div className="min-w-0 flex-1 rounded-lg bg-surface-subtle px-3.5 py-2.5">
            <p className="truncate text-xs text-muted-foreground">
              {term.op ? <span className="sr-only">{OP_WORD[term.op]} </span> : null}
              {term.label}
            </p>
            <p className="truncate font-semibold tabular-nums">{term.value}</p>
          </div>
        </div>
      ))}
      <div className="flex min-w-0 flex-1 basis-44 items-center gap-2">
        <span aria-hidden className="w-3 shrink-0 text-center text-base font-semibold text-muted-foreground">
          =
        </span>
        <div className="min-w-0 flex-1 rounded-lg bg-primary px-3.5 py-2.5 text-primary-foreground">
          <p className="truncate text-xs text-primary-foreground/75">
            <span className="sr-only">equals </span>
            {result.label}
          </p>
          <p className="truncate text-base font-bold tabular-nums">{result.value}</p>
          {result.hint ? <p className="truncate text-[11px] text-primary-foreground/75">{result.hint}</p> : null}
        </div>
      </div>
    </div>
  );
}

/** Thin bar for a share (stitched of cut); the figure is always shown next to it as text too. */
export function ProgressBar({ value, tone = "success" }: { value: number; tone?: "success" | "warning" }) {
  const width = `${Math.max(0, Math.min(100, value))}%`;

  return (
    <span aria-hidden className="block h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <span className={cn("block h-full rounded-full", tone === "success" ? "bg-success" : "bg-warning")} style={{ width }} />
    </span>
  );
}

/** "1 · What stops the season from ending", with an optional note on the right. */
export function StepHeading({ step, title, aside }: { step?: number; title: string; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="text-[15px] font-semibold">
        {step ? <span className="text-muted-foreground">{step} · </span> : null}
        {title}
      </h3>
      {aside ? <p className="text-xs text-muted-foreground">{aside}</p> : null}
    </div>
  );
}

/** Rs 2,48,600 below a lakh; Rs 21.4 L and Rs 1.2 Cr above, for tight cards. */
export function compactMoney(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  const short = (amount: number) => amount.toLocaleString("en-IN", { maximumFractionDigits: 1 });

  if (abs >= 1e7) return `${sign}Rs ${short(abs / 1e7)} Cr`;

  if (abs >= 1e5) return `${sign}Rs ${short(abs / 1e5)} L`;

  return `${sign}Rs ${Math.round(abs).toLocaleString("en-IN")}`;
}

/** Rs 2,48,600: whole rupees for headline figures. */
export const wholeMoney = (value: number) =>
  `${value < 0 ? "−" : ""}Rs ${Math.round(Math.abs(value)).toLocaleString("en-IN")}`;

/** Initials for a person's avatar: "Ram Bahadur" → "RB". */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");

const LEGACY = { bought: "fabricBought", used: "fabricUsed", left: "fabricLeft" } as const;

/** Fabric bought, used or left, unit by unit ("200 m · 90 kg"); "0" when there is none. */
export function fabricText(figures: SeasonFigures, key: "bought" | "used" | "left"): string {
  // Seasons closed before fabric was kept per unit only have the one total.
  if (!figures.fabric) return figures[LEGACY[key]].toLocaleString("en-IN", { maximumFractionDigits: 2 });

  const parts = figures.fabric.filter((line) => line[key] !== 0).map((line) => formatQty(line[key], line.unit));

  return parts.length > 0 ? parts.join(" · ") : "0";
}

/** Whether there is any fabric of that kind (bought, used, left). */
export const hasFabric = (figures: SeasonFigures, key: "bought" | "used" | "left") =>
  figures.fabric ? figures.fabric.some((line) => line[key] > 0) : figures[LEGACY[key]] > 0;
