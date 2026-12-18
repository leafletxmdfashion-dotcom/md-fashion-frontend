"use client";

import { CalendarPlus, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateField } from "@/components/ui/date-field";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useKarigarOptions } from "@/features/production/hooks/use-production";
import { CATEGORY_LABEL, karigarCode } from "@/features/production/lib/format";
import { ApiError } from "@/lib/api-client";
import { formatDate, todayISO } from "@/lib/dates";

import { useStartSeason, type Season, type SeasonList } from "./seasons.api";

/** Field errors from the API by field name, plus its message for anything else. */
export function apiErrors(caught: unknown): { fields: Record<string, string>; message: string } {
  const apiError = caught instanceof ApiError ? caught : null;

  return {
    fields: Object.fromEntries(Object.entries(apiError?.details ?? {}).map(([key, value]) => [key, value[0] ?? ""])),
    message: apiError?.message ?? "Something went wrong. Please try again.",
  };
}

/** Cancel + primary action, stacked on phones. */
export function FormActions({ children }: { children: React.ReactNode }) {
  return <DialogFooter>{children}</DialogFooter>;
}

/** "Garmi 2082" → "Garmi 2083": the last name with its number moved on, as a starting point. */
function nextName(last: string | null): string {
  const match = last?.match(/^(.*?)(\d+)(\D*)$/);

  return match ? `${match[1]}${Number(match[2]) + 1}${match[3]}` : "";
}

/**
 * What to know about a start date: any past or future day works. One inside the last season
 * overlaps it; each season keeps only the work posted in it. Work dated before a future start is
 * refused until that day.
 */
export function startHint(
  startDate: string,
  { lastEnd, lastName, firstPosting }: { lastEnd: string | null; lastName: string | null; firstPosting: string | null },
): string | undefined {
  const today = todayISO();

  if (startDate && startDate > today) {
    return `Starts in the future: nothing can be dated before ${formatDate(startDate)} until then. You can move the start later.`;
  }

  if (firstPosting) {
    return `Your records go back to ${formatDate(firstPosting)}. Start on or before that so they belong to this season.`;
  }

  if (startDate && lastEnd && lastName && startDate <= lastEnd) {
    return `Overlaps ${lastName}, which ended on ${formatDate(lastEnd)}. Work posted from now on counts in this season only; ${lastName} keeps its closed figures.`;
  }

  return "Any day, past or future.";
}

export interface StartSeasonIntro {
  title: string;
  description: React.ReactNode;
  /** The primary button, e.g. "Start season and continue". */
  submitLabel?: string;
}

/**
 * Starts a season: a name and the day it starts. It runs until the admin ends it. `intro` replaces
 * the plain heading when something else opened the dialog (an add button with no season open).
 */
export function StartSeasonDialog({
  data,
  onOpenChange,
  onStarted,
  intro,
}: {
  data: SeasonList;
  onOpenChange: (open: boolean) => void;
  onStarted?: (season: Season) => void;
  intro?: StartSeasonIntro;
}) {
  const startSeason = useStartSeason();
  const { next } = data;
  const suggested = nextName(next.lastName);
  const [name, setName] = useState(suggested);
  const [startDate, setStartDate] = useState(next.suggestedStart);
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const first = data.seasons.length === 0;
  // With no season open, these are the people who were working up to now. Reviewed here; anyone
  // left out stays on file and can be restored later.
  const staff = useKarigarOptions();
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const people = staff.data ?? [];
  const keep = (id: string, on: boolean) =>
    setLeft((current) => {
      const next = new Set(current);

      if (on) next.delete(id);
      else next.add(id);

      return next;
    });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const nextErrors: Record<string, string> = {};

    if (!name.trim()) nextErrors.name = "Give the season a name, e.g. Summer 2082.";

    if (!startDate) nextErrors.startDate = "Choose when the season starts.";

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) return;

    try {
      const season = await startSeason.mutateAsync({
        name: name.trim(),
        startDate,
        notes: notes.trim() || null,
        // If the list could not be loaded, the server carries everyone active forward.
        ...(staff.data ? { rosterIds: people.filter((person) => !left.has(person.id)).map((person) => person.id) } : {}),
      });

      toast.success(`${season.name} has started.`);
      onOpenChange(false);
      onStarted?.(season);
    } catch (caught) {
      const { fields, message } = apiErrors(caught);

      setErrors(fields);
      setFormError(message);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {intro ? (
          <DialogHeader>
            <span className="mb-1.5 grid size-10 place-items-center rounded-full bg-primary-soft text-primary">
              <CalendarPlus className="size-5" aria-hidden />
            </span>
            <DialogTitle>{intro.title}</DialogTitle>
            <DialogDescription>{intro.description}</DialogDescription>
          </DialogHeader>
        ) : (
          <DialogHeader>
            <DialogTitle>{first ? "Start your first season" : "Start season"}</DialogTitle>
            <DialogDescription>New work is counted in this season once it starts.</DialogDescription>
          </DialogHeader>
        )}
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-5">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <Field
            id="season-name"
            label="Season name"
            error={errors.name}
            description={
              suggested && name === suggested ? `Suggested from the last season, ${next.lastName}.` : undefined
            }
          >
            <Input
              {...fieldProps("season-name", errors.name)}
              autoFocus
              maxLength={60}
              placeholder="e.g. Summer 2082"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field
            id="season-start"
            label="Starts on"
            error={errors.startDate}
            description={startHint(startDate, {
              lastEnd: next.lastEnd,
              lastName: next.lastName,
              firstPosting: first ? next.firstPosting : null,
            })}
          >
            <DateField
              {...fieldProps("season-start", errors.startDate)}
              value={startDate}
              onChange={(value) => setStartDate(value)}
            />
          </Field>
          <Field id="season-notes" label="Notes" description="Optional">
            <Textarea
              id="season-notes"
              rows={2}
              maxLength={500}
              placeholder="e.g. Jackets and sweaters"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
          {people.length > 0 ? (
            <fieldset className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <legend className="text-sm font-medium">
                  Staff for this season{" "}
                  <span className="font-normal text-muted-foreground">
                    {people.length - left.size} of {people.length}
                  </span>
                </legend>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setLeft(left.size > 0 ? new Set() : new Set(people.map((person) => person.id)))}
                >
                  {left.size > 0 ? "Select all" : "Clear all"}
                </Button>
              </div>
              <ul className="grid max-h-48 gap-0.5 overflow-y-auto rounded-lg border p-1.5">
                {people.map((person) => (
                  <li key={person.id}>
                    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-2 text-sm hover:bg-muted/60">
                      <Checkbox checked={!left.has(person.id)} onCheckedChange={(on) => keep(person.id, on === true)} />
                      <span className="min-w-0 flex-1 truncate">{person.name}</span>
                      <span className="shrink-0 text-[13px] text-muted-foreground">
                        {karigarCode(person.number)} · {CATEGORY_LABEL[person.category]}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="text-[13px] text-muted-foreground">
                Untick anyone not working this season. They stay on file with their ledger, and can be restored any
                time from Staff &amp; Karigar.
              </p>
            </fieldset>
          ) : null}
          <p className="text-[13px] text-muted-foreground">
            No end date to plan. You end the season when the work is done.
          </p>
          <FormActions>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {intro ? "Not now" : "Cancel"}
            </Button>
            <Button type="submit" disabled={startSeason.isPending}>
              {startSeason.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <CalendarPlus aria-hidden />}
              {intro?.submitLabel ?? "Start season"}
            </Button>
          </FormActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}
