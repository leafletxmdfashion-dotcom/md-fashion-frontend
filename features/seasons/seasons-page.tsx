"use client";

import {
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  ChartNoAxesColumn,
  Folder,
  Loader2,
  Lock,
  Pencil,
  RotateCcw,
  Scissors,
  Search,
  Square,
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate, formatMoney, todayISO } from "@/features/fabric/lib/format";
import { ApiError } from "@/lib/api-client";

import { seasonSlug } from "./season-context";
import {
  useCloseCheck,
  useEndSeason,
  useReopenSeason,
  useSeasons,
  useStartSeason,
  useUpdateSeason,
  type Season,
  type SeasonFigures,
  type SeasonList,
} from "./seasons.api";

const n = (value: number) => value.toLocaleString("en-IN", { maximumFractionDigits: 2 });

const plural = (count: number, word: string) => `${n(count)} ${word}${count === 1 ? "" : "s"}`;

/** Field errors from the API by field name, plus its message for anything else. */
function apiErrors(caught: unknown): { fields: Record<string, string>; message: string } {
  const apiError = caught instanceof ApiError ? caught : null;

  return {
    fields: Object.fromEntries(Object.entries(apiError?.details ?? {}).map(([key, value]) => [key, value[0] ?? ""])),
    message: apiError?.message ?? "Something went wrong. Please try again.",
  };
}

/** "Garmi 2082" → "Garmi 2083": the last name with its number moved on, as a starting point. */
function nextName(last: string | null): string {
  const match = last?.match(/^(.*?)(\d+)(\D*)$/);

  return match ? `${match[1]}${Number(match[2]) + 1}${match[3]}` : "";
}

/** Starts a season: a name and the day it starts. It runs until the admin ends it. */
function StartDialog({ data, onOpenChange }: { data: SeasonList; onOpenChange: (open: boolean) => void }) {
  const startSeason = useStartSeason();
  const { next } = data;
  const [name, setName] = useState(nextName(next.lastName));
  const [startDate, setStartDate] = useState(next.suggestedStart);
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const first = data.seasons.length === 0;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const nextErrors: Record<string, string> = {};

    if (!name.trim()) nextErrors.name = "Give the season a name, e.g. Summer 2082.";

    if (!startDate) nextErrors.startDate = "Choose when the season starts.";

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) return;

    try {
      const season = await startSeason.mutateAsync({ name: name.trim(), startDate, notes: notes.trim() || null });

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
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{first ? "Start your first season" : "Start the next season"}</DialogTitle>
          <DialogDescription>
            Name it as you like. It stays open until you end it; the day you end it is its last day.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <Field id="season-name" label="Season name" error={errors.name}>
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
            description={
              first && next.firstPosting
                ? `Your records go back to ${formatDate(next.firstPosting)}. Start on or before that so they belong to this season.`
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
              onChange={(event) => setStartDate(event.target.value)}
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
  const [name, setName] = useState(season.name);
  const [notes, setNotes] = useState(season.notes ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!name.trim()) return setErrors({ name: "Give the season a name." });

    try {
      await updateSeason.mutateAsync({ id: season.id, name: name.trim(), notes: notes.trim() || null });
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit {season.name}</DialogTitle>
          <DialogDescription>It started on {formatDate(season.startDate)}; that stays.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <Field id="edit-name" label="Season name" error={errors.name}>
            <Input
              {...fieldProps("edit-name", errors.name)}
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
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

/** What the season hands on to the next: stock, open work and balances on its last day. */
function CarryForward({ figures }: { figures: SeasonFigures }) {
  const items = [
    { label: "Fabric in store", value: n(figures.fabricLeft) },
    { label: "Pieces in godown", value: n(figures.godownLeft) },
    { label: "Lots still open", value: n(figures.openLots) },
    ...(figures.payable === null ? [] : [{ label: "Owed to people", value: formatMoney(figures.payable) }]),
  ];

  return (
    <dl className="grid grid-cols-2 gap-2">
      {items.map((item) => (
        <div key={item.label} className="rounded-lg border bg-muted/30 px-3 py-2">
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="font-semibold tabular-nums">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Ends the open season today: checks what is still open, settles cutting pay, says what carries on. */
function EndDialog({ season, onOpenChange }: { season: Season; onOpenChange: (open: boolean) => void }) {
  const endSeason = useEndSeason();
  const check = useCloseCheck(season.id);
  const [payAtCut, setPayAtCut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const data = check.data;
  const missing = data?.cuttingPay.filter((person) => person.missingRates.length > 0) ?? [];
  const pending = data?.cuttingPay.filter((person) => person.pending > 0) ?? [];
  const blocked = !data || data.blockers.length > 0 || missing.length > 0 || (pending.length > 0 && !payAtCut);

  const submit = async () => {
    setError(null);

    try {
      const ended = await endSeason.mutateAsync({ id: season.id, payAtCut });

      toast.success(`${ended.name} has ended. Start the next season when you are ready.`);
      onOpenChange(false);
    } catch (caught) {
      setError(apiErrors(caught).message);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>End {season.name} today?</DialogTitle>
          <DialogDescription>
            It runs {formatDate(season.startDate)} – {formatDate(todayISO())} ({plural(season.days, "day")}).
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-5 text-[13px]">
          {error ? <FormAlert>{error}</FormAlert> : null}
          {check.isError ? (
            <FormAlert>Could not check the season. Close this and try again.</FormAlert>
          ) : !data ? (
            <Skeleton className="h-40 rounded-lg" />
          ) : (
            <>
              {data.blockers.length > 0 ? (
                <section className="grid gap-2 rounded-lg border border-destructive/30 bg-destructive-soft px-3 py-2.5">
                  <h3 className="flex items-center gap-1.5 font-semibold text-destructive">
                    <AlertTriangle className="size-4" aria-hidden />
                    Finish these first
                  </h3>
                  <ul className="grid list-disc gap-1 pl-5">
                    {data.blockers.map((blocker) => (
                      <li key={blocker}>{blocker}</li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {data.cuttingPay.length > 0 ? (
                <section className="grid gap-2">
                  <h3 className="font-semibold">Cutting masters&apos; season pay</h3>
                  <ul className="divide-y rounded-lg border">
                    {data.cuttingPay.map((person) => (
                      <li key={person.karigarId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <span className="font-medium">{person.name}</span>
                        <span className="text-muted-foreground tabular-nums">
                          {person.missingRates.length > 0 ? (
                            <span className="font-medium text-destructive">
                              No rate for {person.missingRates.join(", ")}
                            </span>
                          ) : (
                            [
                              person.earned === null ? null : formatMoney(Number(person.earned)),
                              person.pending > 0 ? `${plural(person.pending, "piece")} not stitched yet` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "Ready"
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {missing.length > 0 ? (
                    <p className="text-muted-foreground">
                      Set the missing rates on{" "}
                      <Link href="/karigar/cutting-pay" className="font-medium text-link hover:underline">
                        Cutting pay
                      </Link>
                      , then come back.
                    </p>
                  ) : null}
                  {pending.length > 0 ? (
                    <label htmlFor="pay-at-cut" className="flex items-start gap-2.5 rounded-lg border px-3 py-2.5">
                      <Checkbox
                        id="pay-at-cut"
                        className="mt-0.5"
                        checked={payAtCut}
                        onCheckedChange={(checked) => setPayAtCut(checked === true)}
                      />
                      <span>
                        <span className="font-medium">Pay pieces not stitched yet at the cut count</span>
                        <span className="block text-muted-foreground">
                          Or keep the season open until they come back from stitching.
                        </span>
                      </span>
                    </label>
                  ) : null}
                </section>
              ) : null}

              <section className="grid gap-2">
                <h3 className="font-semibold">Carries on into the next season</h3>
                <CarryForward figures={data.figures} />
              </section>

              <ul className="grid gap-1.5 text-muted-foreground">
                <li className="flex gap-2">
                  <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  Its dates are locked: a mistake found later is corrected in the next season.
                </li>
                <li className="flex gap-2">
                  <Folder className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  It stays here with all its records. Nothing is deleted.
                </li>
              </ul>
            </>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Keep it open
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={endSeason.isPending || blocked}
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

/** Reopens the season that ended last (Owner only): its cutting pay is taken back until it ends again. */
function ReopenDialog({ season, onOpenChange }: { season: Season; onOpenChange: (open: boolean) => void }) {
  const reopen = useReopenSeason();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (reason.trim().length < 3) return setError("Say why it is being reopened.");

    try {
      await reopen.mutateAsync({ id: season.id, reason: reason.trim() });
      toast.success(`${season.name} is open again.`);
      onOpenChange(false);
    } catch (caught) {
      setError(apiErrors(caught).message);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reopen {season.name}?</DialogTitle>
          <DialogDescription>
            Its dates open for posting again, and the cutting masters&apos; season pay is taken back until you end it
            again.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
          {error ? <FormAlert>{error}</FormAlert> : null}
          <Field id="reopen-reason" label="Reason">
            <Textarea
              id="reopen-reason"
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={reopen.isPending}>
              {reopen.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />}
              Reopen
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The open season: how long it has run, what it has done, and what the admin can do with it. */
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
  const figures = useCloseCheck(season.id).data?.figures;
  const done = figures
    ? [
        { label: "Cut", value: figures.cut },
        { label: "Stitched", value: figures.stitched },
        { label: "Packed", value: figures.packed },
        { label: "Dispatched", value: figures.dispatched },
      ]
    : null;

  return (
    <section
      aria-labelledby="current-season"
      className="grid gap-4 rounded-xl border border-success/30 bg-card p-4 shadow-xs sm:p-5"
    >
      <div className="flex flex-wrap items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-success-soft text-success">
          <CalendarClock className="size-5" aria-hidden />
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
            Day {n(season.days)} · started {formatDate(season.startDate)} by {season.startedBy}
          </p>
        </div>
        <div className="flex basis-full flex-wrap gap-2 sm:basis-auto">
          <Button variant="outline" render={<Link href={`/seasons/${season.id}`} />} nativeButton={false}>
            <ChartNoAxesColumn aria-hidden />
            Summary
          </Button>
          <Button variant="outline" render={<Link href="/karigar/cutting-pay" />} nativeButton={false}>
            <Scissors aria-hidden />
            Cutting pay
          </Button>
          {canManage ? (
            <>
              <Button variant="outline" onClick={onEdit}>
                <Pencil aria-hidden />
                Edit
              </Button>
              <Button variant="outline" className="text-destructive hover:text-destructive" onClick={onEnd}>
                <Square aria-hidden />
                End season
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {done ? (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {done.map((item) => (
            <div key={item.label} className="rounded-lg bg-muted/40 px-3 py-2">
              <dt className="text-xs text-muted-foreground">{item.label}</dt>
              <dd className="text-base font-semibold tabular-nums">{n(item.value)} pcs</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {season.notes ? <p className="text-[13px] text-muted-foreground">{season.notes}</p> : null}
    </section>
  );
}

/** One ended season, as a folder: opening it shows the whole app for that season, read-only. */
function SeasonFolder({ season, onReopen }: { season: Season; onReopen?: () => void }) {
  return (
    <li className="grid gap-2">
      <Link
        href={`/dashboard?season=${seasonSlug(season)}`}
        aria-label={`Open ${season.name}`}
        className="grid h-full gap-3 rounded-xl border bg-card p-4 shadow-xs transition-colors outline-none hover:border-foreground/20 hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-warning-soft text-warning">
            <Folder className="size-6" aria-hidden />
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
        {season.figures ? (
          <dl className="grid grid-cols-3 gap-2 text-xs">
            {[
              { label: "Cut", value: n(season.figures.cut) },
              { label: "Packed", value: n(season.figures.packed) },
              season.figures.cost === null
                ? { label: "Dispatched", value: n(season.figures.dispatched) }
                : { label: "Cost", value: formatMoney(season.figures.cost) },
            ].map((item) => (
              <div key={item.label} className="min-w-0 rounded-md bg-muted/40 px-2 py-1.5">
                <dt className="text-muted-foreground">{item.label}</dt>
                <dd className="truncate font-semibold tabular-nums">{item.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {plural(season.days, "day")} · ended by {season.closedBy}
          </span>
          <span className="font-medium text-link">Open in app →</span>
        </p>
      </Link>
      <Button variant="outline" size="sm" render={<Link href={`/seasons/${season.id}`} />} nativeButton={false}>
        <ChartNoAxesColumn aria-hidden />
        Season summary
      </Button>
      {onReopen ? (
        <Button variant="outline" size="sm" onClick={onReopen} aria-label={`Reopen ${season.name}`}>
          <RotateCcw aria-hidden />
          Reopen this season
        </Button>
      ) : null}
    </li>
  );
}

/** The seasons: the open one, and every ended one, kept for good. */
export function SeasonsPage() {
  const { data: user } = useCurrentUser();
  const seasons = useSeasons();
  const [dialog, setDialog] = useState<"start" | "edit" | "end" | "reopen" | null>(null);
  const [search, setSearch] = useState("");
  const canManage = hasPermission(user, "seasons.manage");
  const data = seasons.data;
  const current = data?.current ?? null;
  const past = data?.seasons.filter((season) => season.status === "CLOSED") ?? [];
  // Only the season that ended last can be reopened, and only while no other is open.
  const latest = current ? null : ([...past].sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? null);
  const canReopen = hasPermission(user, "seasons.reopen") && latest !== null;
  const close = (open: boolean) => (open ? undefined : setDialog(null));
  const term = search.trim().toLowerCase();
  // Ended seasons by the year they started, newest first.
  const years = Object.entries(
    Object.groupBy(
      past.filter((season) => !term || season.name.toLowerCase().includes(term)),
      (season) => season.startDate.slice(0, 4),
    ),
  ).sort(([a], [b]) => b.localeCompare(a));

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
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 id="past-seasons" className="text-[15px] font-semibold">
                    Past seasons
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Ended seasons are kept for good, read-only, with everything posted in them.
                  </p>
                </div>
                {past.length > 3 ? (
                  <InputGroup className="w-full sm:w-64">
                    <InputGroupAddon>
                      <Search aria-hidden />
                    </InputGroupAddon>
                    <InputGroupInput
                      type="search"
                      aria-label="Search seasons"
                      placeholder="Search seasons"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </InputGroup>
                ) : null}
              </div>
              {past.length === 0 ? (
                <p className="rounded-xl border border-dashed px-4 py-6 text-center text-[13px] text-muted-foreground">
                  Your ended seasons will appear here.
                </p>
              ) : years.length === 0 ? (
                <p className="rounded-xl border border-dashed px-4 py-6 text-center text-[13px] text-muted-foreground">
                  No season matches “{search.trim()}”.
                </p>
              ) : (
                years.map(([year, list]) => (
                  <div key={year} className="grid gap-2">
                    <h3 className="text-xs font-semibold tracking-wide text-muted-foreground">{year}</h3>
                    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {(list ?? []).map((season) => (
                        <SeasonFolder
                          key={season.id}
                          season={season}
                          onReopen={canReopen && season.id === latest?.id ? () => setDialog("reopen") : undefined}
                        />
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </section>
          </div>
        )}

        {dialog === "start" && data && canManage ? <StartDialog data={data} onOpenChange={close} /> : null}
        {dialog === "edit" && current ? <EditDialog season={current} onOpenChange={close} /> : null}
        {dialog === "end" && current ? <EndDialog season={current} onOpenChange={close} /> : null}
        {dialog === "reopen" && latest ? <ReopenDialog season={latest} onOpenChange={close} /> : null}
      </Page>
    </RequirePermission>
  );
}
