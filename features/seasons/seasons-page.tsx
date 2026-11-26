"use client";

import {
  CalendarClock,
  CalendarPlus,
  Folder,
  Leaf,
  Loader2,
  Lock,
  Pencil,
  Snowflake,
  Square,
  Sun,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { Page } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate, todayISO } from "@/features/fabric/lib/format";
import { ApiError } from "@/lib/api-client";
import { seasonSlug } from "./season-context";
import { cn } from "@/lib/utils";

import {
  useEndSeason,
  useSeasons,
  useStartSeason,
  useUpdateSeason,
  type Season,
  type SeasonKind,
  type SeasonList,
} from "./seasons.api";

const KIND: Record<SeasonKind, { label: string; icon: LucideIcon }> = {
  SUMMER: { label: "Summer", icon: Sun },
  WINTER: { label: "Winter", icon: Snowflake },
  OTHER: { label: "Other", icon: Leaf },
};

const KINDS = (Object.keys(KIND) as SeasonKind[]).map((value) => ({ value, label: KIND[value].label }));

const LENGTHS = [
  { value: "3", label: "3 months" },
  { value: "4", label: "4 months" },
  { value: "6", label: "6 months" },
  { value: "custom", label: "Custom" },
] as const;

type Length = (typeof LENGTHS)[number]["value"];

const n = (value: number) => value.toLocaleString("en-IN");

const plural = (count: number, word: string) => `${n(count)} ${word}${count === 1 ? "" : "s"}`;

/** YYYY-MM-DD plus whole months, then back a day: "3 months from 1 Jan" ends 31 Mar. */
function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const end = new Date(Date.UTC(year, month - 1 + months, day) - 86_400_000);

  return end.toISOString().slice(0, 10);
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1;

/** The BS year for a date, near enough to suggest (BS starts mid-April). */
function bsYear(date: string): number {
  const [year, month] = date.split("-").map(Number) as [number, number];

  return year + (month >= 4 ? 57 : 56);
}

/** Field errors from the API by field name, plus its message for anything else. */
function apiErrors(caught: unknown): { fields: Record<string, string>; message: string } {
  const apiError = caught instanceof ApiError ? caught : null;

  return {
    fields: Object.fromEntries(Object.entries(apiError?.details ?? {}).map(([key, value]) => [key, value[0] ?? ""])),
    message: apiError?.message ?? "Something went wrong. Please try again.",
  };
}

/** Starts a season: kind and BS year name it, then when it starts and how long it should run. */
function StartDialog({ data, onOpenChange }: { data: SeasonList; onOpenChange: (open: boolean) => void }) {
  const startSeason = useStartSeason();
  const { next } = data;
  const firstKind: SeasonKind = next.suggestedKind ?? (Number(next.suggestedStart.slice(5, 7)) >= 10 ? "WINTER" : "SUMMER");
  const firstYear =
    next.lastYear === null ? bsYear(next.suggestedStart) : next.suggestedKind === "SUMMER" ? next.lastYear + 1 : next.lastYear;
  const [kind, setKind] = useState<SeasonKind>(firstKind);
  const [year, setYear] = useState(String(firstYear));
  const [name, setName] = useState(`${KIND[firstKind].label} ${firstYear}`);
  const [named, setNamed] = useState(false);
  const [startDate, setStartDate] = useState(next.suggestedStart);
  const [length, setLength] = useState<Length>("3");
  const [plannedEnd, setPlannedEnd] = useState(addMonths(next.suggestedStart, 3));
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const first = data.seasons.length === 0;

  // The name follows the kind and year until it is typed over.
  const rename = (nextKind: SeasonKind, nextYear: string) => {
    if (!named) setName(`${KIND[nextKind].label} ${nextYear}`.trim());
  };

  const setStart = (value: string) => {
    setStartDate(value);

    if (length !== "custom" && value) setPlannedEnd(addMonths(value, Number(length)));
  };

  const setRun = (value: Length) => {
    setLength(value);

    if (value !== "custom" && startDate) setPlannedEnd(addMonths(startDate, Number(value)));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const nextErrors: Record<string, string> = {};

    if (!name.trim()) nextErrors.name = "Enter the season's name.";

    if (!/^\d{4}$/.test(year)) nextErrors.year = "Enter the year in BS, e.g. 2082.";

    if (!startDate) nextErrors.startDate = "Choose when the season starts.";

    if (!plannedEnd || plannedEnd < startDate) nextErrors.plannedEnd = "The planned end must be on or after the start.";

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) return;

    try {
      const season = await startSeason.mutateAsync({
        name: name.trim(),
        kind,
        year: Number(year),
        startDate,
        plannedEnd,
        notes: notes.trim() || null,
      });

      toast.success(`${season.name} has started.`);
      onOpenChange(false);
    } catch (caught) {
      const { fields, message } = apiErrors(caught);

      setErrors(fields);
      setFormError(message);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{first ? "Start your first season" : "Start the next season"}</DialogTitle>
          <DialogDescription>
            Everything posted from its start date belongs to this season, until you end it.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <Field id="season-kind" label="Season">
            <SegmentedControl
              id="season-kind"
              aria-label="Season"
              fill
              value={kind}
              onValueChange={(value) => {
                setKind(value);
                rename(value, year);
              }}
              options={KINDS}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
            <Field id="season-year" label="Year (BS)" error={errors.year}>
              <Input
                {...fieldProps("season-year", errors.year)}
                inputMode="numeric"
                maxLength={4}
                value={year}
                onChange={(event) => {
                  setYear(event.target.value);
                  rename(kind, event.target.value);
                }}
              />
            </Field>
            <Field id="season-name" label="Name" error={errors.name}>
              <Input
                {...fieldProps("season-name", errors.name)}
                maxLength={60}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setNamed(true);
                }}
              />
            </Field>
          </div>
          <Field
            id="season-start"
            label="Starts on"
            error={errors.startDate}
            description={
              first
                ? next.firstPosting
                  ? `Your records go back to ${formatDate(next.firstPosting)}. Start on or before that so they belong to this season.`
                  : undefined
                : next.earliestStart
                  ? `The last season ended the day before ${formatDate(next.earliestStart)}.`
                  : undefined
            }
          >
            <Input
              {...fieldProps("season-start", errors.startDate)}
              type="date"
              min={next.earliestStart ?? undefined}
              max={todayISO()}
              value={startDate}
              onChange={(event) => setStart(event.target.value)}
            />
          </Field>
          <Field id="season-length" label="Planned length" description="Only a reminder. You end the season yourself.">
            <SegmentedControl
              id="season-length"
              aria-label="Planned length"
              fill
              value={length}
              onValueChange={setRun}
              options={LENGTHS}
            />
          </Field>
          <Field id="season-planned-end" label="Planned to end on" error={errors.plannedEnd}>
            <Input
              {...fieldProps("season-planned-end", errors.plannedEnd)}
              type="date"
              min={startDate || undefined}
              value={plannedEnd}
              onChange={(event) => {
                setPlannedEnd(event.target.value);
                setLength("custom");
              }}
            />
          </Field>
          <Field id="season-notes" label="Notes" description="Optional">
            <Textarea
              id="season-notes"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
          {startDate && plannedEnd >= startDate ? (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-[13px]">
              <span className="font-medium">{name || "This season"}</span> runs from {formatDate(startDate)}, planned
              to about {formatDate(plannedEnd)} ({plural(daysBetween(startDate, plannedEnd), "day")}).
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={startSeason.isPending}>
              {startSeason.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <CalendarPlus aria-hidden />}
              Start season
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ season, onOpenChange }: { season: Season; onOpenChange: (open: boolean) => void }) {
  const updateSeason = useUpdateSeason();
  const [kind, setKind] = useState<SeasonKind>(season.kind);
  const [year, setYear] = useState(String(season.year));
  const [name, setName] = useState(season.name);
  const [plannedEnd, setPlannedEnd] = useState(season.plannedEnd);
  const [notes, setNotes] = useState(season.notes ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!/^\d{4}$/.test(year)) return setErrors({ year: "Enter the year in BS, e.g. 2082." });

    try {
      await updateSeason.mutateAsync({
        id: season.id,
        name: name.trim(),
        kind,
        year: Number(year),
        plannedEnd,
        notes: notes.trim() || null,
      });
      toast.success("Season saved.");
      onOpenChange(false);
    } catch (caught) {
      const { fields, message } = apiErrors(caught);

      setErrors(fields);
      setFormError(message);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit {season.name}</DialogTitle>
          <DialogDescription>
            It started on {formatDate(season.startDate)}; that stays. Change its name or when you plan to end it.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <Field id="edit-kind" label="Season">
            <SegmentedControl
              id="edit-kind"
              aria-label="Season"
              fill
              value={kind}
              onValueChange={setKind}
              options={KINDS}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
            <Field id="edit-year" label="Year (BS)" error={errors.year}>
              <Input
                {...fieldProps("edit-year", errors.year)}
                inputMode="numeric"
                maxLength={4}
                value={year}
                onChange={(event) => setYear(event.target.value)}
              />
            </Field>
            <Field id="edit-name" label="Name" error={errors.name}>
              <Input
                {...fieldProps("edit-name", errors.name)}
                maxLength={60}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
          </div>
          <Field id="edit-planned-end" label="Planned to end on" error={errors.plannedEnd}>
            <Input
              {...fieldProps("edit-planned-end", errors.plannedEnd)}
              type="date"
              min={season.startDate}
              value={plannedEnd}
              onChange={(event) => setPlannedEnd(event.target.value)}
            />
          </Field>
          <Field id="edit-notes" label="Notes" description="Optional">
            <Textarea
              id="edit-notes"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateSeason.isPending}>
              {updateSeason.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Ends the open season: says plainly what that does before doing it. */
function EndDialog({ season, onOpenChange }: { season: Season; onOpenChange: (open: boolean) => void }) {
  const endSeason = useEndSeason();
  const [endDate, setEndDate] = useState(todayISO());
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);

    try {
      const ended = await endSeason.mutateAsync({ id: season.id, endDate });

      toast.success(`${ended.name} has ended. Start the next season when you are ready.`);
      onOpenChange(false);
    } catch (caught) {
      const { fields, message } = apiErrors(caught);

      setError(fields.endDate ?? message);
    }
  };

  const points = [
    `Nothing can be posted dated ${formatDate(season.startDate)} – ${formatDate(endDate || todayISO())} any more. A mistake found later is corrected today, in the next season.`,
    "Unfinished work, fabric and godown stock and everyone's balances carry on into the next season by themselves.",
    "The season stays here with all its records. Nothing is deleted.",
    "The next season is not started for you. Until you start it, nothing new can be posted.",
  ];

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>End {season.name}?</DialogTitle>
          <DialogDescription>
            It has run {plural(season.days, "day")} since {formatDate(season.startDate)}.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 text-[13px]">
          {error ? <FormAlert>{error}</FormAlert> : null}
          <ul className="grid gap-2">
            {points.map((point) => (
              <li key={point} className="flex gap-2.5">
                <Lock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span>{point}</span>
              </li>
            ))}
          </ul>
          <Field id="season-end" label="Last day of the season" description="Usually today.">
            <Input
              id="season-end"
              type="date"
              min={season.startDate}
              max={todayISO()}
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </Field>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Keep it open
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={endSeason.isPending || !endDate}
            onClick={() => void submit()}
          >
            {endSeason.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Square aria-hidden />}
            End {season.name}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The open season: how far into its planned length, and what the admin can do with it. */
function CurrentSeason({
  season,
  canManage,
  onEdit,
  onEnd,
}: {
  season: Season;
  canManage: boolean;
  onEdit: () => void;
  onEnd: () => void;
}) {
  const Icon = KIND[season.kind].icon;
  const left = season.plannedDays - season.days;
  const tone = season.overdueDays > 0 ? "danger" : left <= 7 ? "warning" : "success";
  const progress = Math.min(100, (season.days / Math.max(1, season.plannedDays)) * 100);

  return (
    <section
      aria-labelledby="current-season"
      className="grid gap-4 rounded-xl border border-success/30 bg-card p-4 shadow-xs sm:p-5"
    >
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-success-soft text-success">
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-48 flex-1">
          <p className="text-xs font-medium text-muted-foreground">Current season</p>
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="current-season" className="text-lg font-semibold">
              {season.name}
            </h2>
            <StatusChip tone="success">Open</StatusChip>
          </div>
          <p className="text-[13px] text-muted-foreground">
            Started {formatDate(season.startDate)} by {season.startedBy} · planned to end{" "}
            {formatDate(season.plannedEnd)}
          </p>
        </div>
        {canManage ? (
          <div className="flex basis-full flex-wrap gap-2 sm:basis-auto">
            <Button variant="outline" onClick={onEdit}>
              <Pencil aria-hidden />
              Edit
            </Button>
            <Button variant="outline" className="text-destructive hover:text-destructive" onClick={onEnd}>
              <Square aria-hidden />
              End season
            </Button>
          </div>
        ) : null}
      </div>

      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
          <span className="font-medium tabular-nums">
            Day {n(season.days)} of {n(season.plannedDays)}
          </span>
          <span
            className={cn(
              "text-xs tabular-nums",
              tone === "danger" ? "font-medium text-destructive" : tone === "warning" ? "font-medium text-warning" : "text-muted-foreground",
            )}
          >
            {season.overdueDays > 0
              ? `${plural(season.overdueDays, "day")} past the planned end`
              : left === 0
                ? "Planned to end today"
                : `${plural(left, "day")} left`}
          </span>
        </div>
        <div
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Season progress"
          aria-valuemin={0}
          aria-valuemax={season.plannedDays}
          aria-valuenow={Math.min(season.days, season.plannedDays)}
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width]",
              tone === "danger" ? "bg-destructive" : tone === "warning" ? "bg-warning" : "bg-success",
            )}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
      {season.notes ? <p className="text-[13px] text-muted-foreground">{season.notes}</p> : null}
    </section>
  );
}

/** One ended season, as a folder: opening it shows the whole app for that season, read-only. */
function SeasonFolder({ season }: { season: Season }) {
  const Icon = KIND[season.kind].icon;

  return (
    <li>
      <Link
        href={`/dashboard?season=${seasonSlug(season)}`}
        aria-label={`Open ${season.name}`}
        className="grid h-full gap-3 rounded-xl border bg-card p-4 shadow-xs transition-colors outline-none hover:border-foreground/20 hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
      <div className="flex items-start gap-3">
        <span className="relative grid size-11 shrink-0 place-items-center rounded-lg bg-warning-soft text-warning">
          <Folder className="size-6" aria-hidden />
          <Icon className="absolute -right-1 -bottom-1 size-4 rounded-full bg-card p-0.5 text-muted-foreground" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{season.name}</p>
          <p className="text-xs text-muted-foreground">
            {formatDate(season.startDate)} – {formatDate(season.endDate!)}
          </p>
        </div>
        <StatusChip tone="neutral">
          <Lock className="mr-1 inline size-3" aria-hidden />
          Closed
        </StatusChip>
      </div>
      <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {plural(season.days, "day")} · ended by {season.closedBy}
        </span>
        <span className="font-medium text-link">Open →</span>
      </p>
      </Link>
    </li>
  );
}

/** The seasons: the open one with its progress, and every ended one, kept for good. */
export function SeasonsPage() {
  const { data: user } = useCurrentUser();
  const seasons = useSeasons();
  const [dialog, setDialog] = useState<"start" | "edit" | "end" | null>(null);
  const canManage = hasPermission(user, "seasons.manage");
  const data = seasons.data;
  const current = data?.current ?? null;
  const past = data?.seasons.filter((season) => season.status === "CLOSED") ?? [];
  const close = (open: boolean) => (open ? undefined : setDialog(null));

  return (
    <RequirePermission permission="seasons.view" title="Seasons">
      <Page
        title="Seasons"
        description="Work is counted season by season. Start a season when it begins and end it when it is over; ended seasons stay here with all their records."
      >
        {seasons.isError ? (
          <ErrorState title="Could not load the seasons" error={seasons.error} onRetry={() => void seasons.refetch()} />
        ) : !data ? (
          <div className="grid gap-4" aria-busy>
            <Skeleton className="h-36 rounded-xl" />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 3 }, (_, index) => (
                <Skeleton key={index} className="h-28 rounded-xl" />
              ))}
            </div>
          </div>
        ) : (
          <div className="grid gap-8">
            {current ? (
              <CurrentSeason
                season={current}
                canManage={canManage}
                onEdit={() => setDialog("edit")}
                onEnd={() => setDialog("end")}
              />
            ) : (
              <section className="rounded-xl border border-dashed bg-card">
                <EmptyState
                  icon={CalendarClock}
                  title={data.seasons.length === 0 ? "No season started yet" : "No season is open"}
                  description={
                    data.seasons.length === 0
                      ? "Start your first season to count work season by season. Until then nothing is locked."
                      : canManage
                        ? "Nothing new can be posted until the next season starts. Start it when you are ready."
                        : "Nothing new can be posted until an admin starts the next season."
                  }
                  action={
                    canManage ? (
                      <Button onClick={() => setDialog("start")}>
                        <CalendarPlus aria-hidden />
                        {data.seasons.length === 0 ? "Start first season" : "Start next season"}
                      </Button>
                    ) : null
                  }
                />
              </section>
            )}

            <section aria-labelledby="past-seasons" className="grid gap-3">
              <div>
                <h2 id="past-seasons" className="text-[15px] font-semibold">
                  Past seasons
                </h2>
                <p className="text-xs text-muted-foreground">
                  Ended seasons are kept for good, read-only, with everything posted in them.
                </p>
              </div>
              {past.length === 0 ? (
                <p className="rounded-xl border border-dashed px-4 py-6 text-center text-[13px] text-muted-foreground">
                  Your ended seasons will appear here.
                </p>
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {past.map((season) => (
                    <SeasonFolder key={season.id} season={season} />
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {dialog === "start" && data && canManage ? <StartDialog data={data} onOpenChange={close} /> : null}
        {dialog === "edit" && current ? <EditDialog season={current} onOpenChange={close} /> : null}
        {dialog === "end" && current ? <EndDialog season={current} onOpenChange={close} /> : null}
      </Page>
    </RequirePermission>
  );
}
