"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "cn";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  BS_CONFIRMED_THROUGH,
  BS_FIRST_YEAR,
  BS_LAST_YEAR,
  BS_MONTHS,
  adToBs,
  bsMonthDays,
  bsToAd,
  formatDay,
  inBsRange,
} from "@/lib/calendar";
import { displayCalendar, formatDate, fromInputText, todayISO, toInputText } from "@/lib/dates";

// One date input for the whole app. Its value is always the AD date (YYYY-MM-DD, "" for none), as
// the API takes it; what the user sees and types is their calendar. AD users get the browser's
// date input; BS users type YYYY-MM-DD in BS or pick from a Bikram Sambat month.

type InputProps = Omit<React.ComponentProps<"input">, "type" | "value" | "defaultValue" | "onChange" | "min" | "max">;

export interface DateFieldProps extends InputProps {
  /** AD YYYY-MM-DD, or "" for no date. */
  value: string;
  /** Called with the AD date, or "" when the field is cleared or what was typed is not a date. */
  onChange: (value: string) => void;
  /** Earliest and latest AD dates offered. */
  min?: string | undefined;
  max?: string | undefined;
}

export function DateField(props: DateFieldProps) {
  if (displayCalendar() === "BS") return <BsDateField {...props} />;

  const { value, onChange, ...rest } = props;

  return <Input {...rest} type="date" value={value} onChange={(event) => onChange(event.target.value)} />;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

// Typed dates this far from today's BS year are almost always an AD year typed by habit (BS runs
// ~57 years ahead), so they are refused rather than saved ~57 years off.
const MAX_YEARS_AWAY = 40;

/** The AD date for BS text, or why it is not accepted. */
function readTyped(text: string): { iso: string } | { problem: string } {
  const iso = fromInputText(text);

  if (iso === null) return { problem: "Type the date as YYYY-MM-DD in Bikram Sambat, e.g. 2083-08-21." };

  const typedYear = Number(text.trim().slice(0, 4));

  if (Math.abs(typedYear - adToBs(todayISO()).year) > MAX_YEARS_AWAY) {
    return { problem: `${typedYear} looks like an English (AD) year. Type the year in Bikram Sambat, e.g. ${adToBs(todayISO()).year}.` };
  }

  return { iso };
}

function BsDateField({ value, onChange, min, max, className, id, disabled, onBlur, ...rest }: DateFieldProps) {
  // What the user is typing, until it leaves the field; otherwise the value in BS.
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(value);
  // The last value this field sent, to tell its own changes from a reset or preset outside it.
  const [sent, setSent] = useState(value);
  const fallbackId = useId();

  if (value !== seen) {
    setSeen(value);

    if (value !== sent) setDraft(null);
  }

  const send = (next: string) => {
    setSent(next);
    onChange(next);
  };

  const text = draft ?? toInputText(value);
  const typed = draft !== null && draft.trim() !== "" ? readTyped(draft) : null;
  const outside = value && ((min && value < min) || (max && value > max));
  const problem =
    typed && "problem" in typed
      ? typed.problem
      : outside
        ? max && value > max
          ? `Choose ${formatDate(max)} or earlier.`
          : `Choose ${formatDate(min!)} or later.`
        : null;
  const problemId = `${id ?? fallbackId}-bs-problem`;
  const describedBy = [rest["aria-describedby"], problem ? problemId : null].filter(Boolean).join(" ") || undefined;

  const type = (next: string) => {
    setDraft(next);

    const read = next.trim() === "" ? null : readTyped(next);

    // Only a complete YYYY-MM-DD counts while typing, so "2083-08-2" on the way to "2083-08-21"
    // is not sent as the 2nd; shorter forms (2083-8-5) are taken when the field is left.
    send(read && "iso" in read && /^\s*\d{4}\D\d{2}\D\d{2}\s*$/.test(next) ? read.iso : "");
  };

  const pick = (iso: string) => {
    setDraft(null);
    send(iso);
    setOpen(false);
  };

  return (
    <div className={cn("grid gap-1", className)}>
      <div className="relative">
        <Input
          {...rest}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="YYYY-MM-DD (BS)"
          disabled={disabled}
          value={text}
          title={value ? `${formatDay(value, "BS")} · ${formatDay(value, "AD")}` : undefined}
          aria-invalid={rest["aria-invalid"] || Boolean(problem) || undefined}
          aria-describedby={describedBy}
          onChange={(event) => type(event.target.value)}
          onBlur={(event) => {
            // A date that reads well is taken and shown the standard way; a wrong one stays to be fixed.
            if (typed && "iso" in typed) {
              if (typed.iso !== value) send(typed.iso);

              setDraft(null);
            }

            onBlur?.(event);
          }}
          className="pr-9"
        />
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            disabled={disabled}
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute top-0 right-0 size-9 text-muted-foreground"
                aria-label="Choose a date from the Nepali calendar"
              />
            }
          >
            <CalendarDays aria-hidden />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-76 gap-3 p-3">
            <BsMonth value={value} min={min} max={max} onPick={pick} />
          </PopoverContent>
        </Popover>
      </div>
      {problem ? (
        <p id={problemId} className="text-xs text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

/** A Bikram Sambat month to pick a day from; each day also shows its AD day. */
function BsMonth({
  value,
  min,
  max,
  onPick,
}: {
  value: string;
  min?: string | undefined;
  max?: string | undefined;
  onPick: (iso: string) => void;
}) {
  const today = todayISO();
  const start = adToBs(value && inBsRange(value) ? value : inBsRange(today) ? today : bsToAd({ year: 2083, month: 1, day: 1 }));
  const [shown, setShown] = useState({ year: start.year, month: start.month });
  const days = bsMonthDays(shown.year, shown.month);
  const first = bsToAd({ ...shown, day: 1 });
  const lead = new Date(`${first}T00:00:00Z`).getUTCDay();
  const selected = value && inBsRange(value) ? value : null;

  const move = (by: number) => {
    const index = shown.year * 12 + shown.month - 1 + by;
    const year = Math.floor(index / 12);

    if (year < BS_FIRST_YEAR || year > BS_LAST_YEAR) return;

    setShown({ year, month: (index % 12) + 1 });
  };

  const years = Array.from({ length: BS_LAST_YEAR - BS_FIRST_YEAR + 1 }, (_, index) => BS_FIRST_YEAR + index);
  const atStart = shown.year === BS_FIRST_YEAR && shown.month === 1;
  const atEnd = shown.year === BS_LAST_YEAR && shown.month === 12;

  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => move(-1)} disabled={atStart} aria-label="Previous month">
          <ChevronLeft aria-hidden />
        </Button>
        <select
          aria-label="Month"
          className="h-8 min-w-0 flex-1 rounded-md border border-input bg-card px-1.5 text-[13px]"
          value={shown.month}
          onChange={(event) => setShown({ ...shown, month: Number(event.target.value) })}
        >
          {BS_MONTHS.map((name, index) => (
            <option key={name} value={index + 1}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label="Year"
          className="h-8 w-20 rounded-md border border-input bg-card px-1.5 text-[13px] tabular-nums"
          value={shown.year}
          onChange={(event) => setShown({ ...shown, year: Number(event.target.value) })}
        >
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
        <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => move(1)} disabled={atEnd} aria-label="Next month">
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <div role="grid" aria-label={`${BS_MONTHS[shown.month - 1]} ${shown.year}`} className="grid grid-cols-7 gap-0.5 text-center">
        {WEEKDAYS.map((day) => (
          <div key={day} role="columnheader" className="pb-1 text-[11px] font-medium text-muted-foreground">
            {day}
          </div>
        ))}
        {Array.from({ length: lead }, (_, index) => (
          <div key={`lead-${index}`} aria-hidden />
        ))}
        {Array.from({ length: days }, (_, index) => {
          const iso = bsToAd({ ...shown, day: index + 1 });
          const blocked = Boolean((min && iso < min) || (max && iso > max));
          const isSelected = iso === selected;

          return (
            <button
              key={iso}
              type="button"
              disabled={blocked}
              aria-pressed={isSelected}
              aria-label={`${formatDay(iso, "BS")} (${formatDay(iso, "AD")})`}
              onClick={() => onPick(iso)}
              className={cn(
                "flex h-9 flex-col items-center justify-center rounded-md text-[13px] leading-none tabular-nums transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-35",
                iso === today && !isSelected && "ring-1 ring-primary/50",
                isSelected && "bg-primary text-primary-foreground hover:bg-primary",
              )}
            >
              <span>{index + 1}</span>
              <span className={cn("mt-0.5 text-[9px]", isSelected ? "text-primary-foreground/80" : "text-muted-foreground")}>
                {Number(iso.slice(8))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground">
        <span>{selected ? `${formatDay(selected, "BS")} = ${formatDay(selected, "AD")}` : "Small numbers: AD day"}</span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          disabled={Boolean((min && today < min) || (max && today > max)) || !inBsRange(today)}
          onClick={() => onPick(today)}
        >
          Today
        </Button>
      </div>
      {shown.year > BS_CONFIRMED_THROUGH ? (
        <p className="text-[11px] text-muted-foreground">
          Month lengths from {BS_CONFIRMED_THROUGH + 1} BS are projected until the official calendar is published.
        </p>
      ) : null}
    </div>
  );
}
