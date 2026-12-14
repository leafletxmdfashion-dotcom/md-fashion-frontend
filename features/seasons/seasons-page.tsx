"use client";

import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarPlus,
  ChartNoAxesColumn,
  Check,
  CircleCheck,
  Folder,
  FolderOpen,
  Loader2,
  Lock,
  Pencil,
  RotateCcw,
  Scissors,
  Search,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { Page } from "@/components/page-header";
import { ErrorState } from "@/components/states";
import { DateField } from "@/components/ui/date-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate, todayISO, yearKey } from "@/lib/dates";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import { seasonSlug } from "./season-context";
import { NoSeasonBanner } from "./season-switcher";
import { compactMoney, fabricText, hasFabric, Metrics, Pill, StepHeading, wholeMoney } from "./season-ui";
import {
  useCloseCheck,
  useCuttingMasters,
  useEndSeason,
  useReopenSeason,
  useSeasons,
  useSeasonSummary,
  useStartSeason,
  useUpdateSeason,
  type Season,
  type SeasonList,
} from "./seasons.api";

const n = (value: number) => value.toLocaleString("en-IN", { maximumFractionDigits: 2 });

const plural = (count: number, word: string, many = `${word}s`) => `${n(count)} ${count === 1 ? word : many}`;

const sum = <T,>(rows: readonly T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);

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

/** Cancel + primary action, stacked on phones. */
function FormActions({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>;
}

// ---------- dialogs ----------

/**
 * What to know about a start date: any past or future day works. One inside the last season
 * overlaps it; each season keeps only the work posted in it. Work dated before a future start is
 * refused until that day.
 */
function startHint(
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

/** Starts a season: a name and the day it starts. It runs until the admin ends it. */
function StartDialog({ data, onOpenChange }: { data: SeasonList; onOpenChange: (open: boolean) => void }) {
  const startSeason = useStartSeason();
  const { next } = data;
  const suggested = nextName(next.lastName);
  const [name, setName] = useState(suggested);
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
          <DialogTitle className="text-lg font-semibold">{first ? "Start your first season" : "Start season"}</DialogTitle>
          <DialogDescription>New work is counted in this season once it starts.</DialogDescription>
        </DialogHeader>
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
          <p className="text-[13px] text-muted-foreground">
            No end date to plan. You end the season when the work is done.
          </p>
          <FormActions>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={startSeason.isPending}>
              {startSeason.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <CalendarPlus aria-hidden />}
              Start season
            </Button>
          </FormActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({
  season,
  lastEnd,
  lastName,
  onOpenChange,
}: {
  season: Season;
  lastEnd: string | null;
  lastName: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const updateSeason = useUpdateSeason();
  const [name, setName] = useState(season.name);
  const [startDate, setStartDate] = useState(season.startDate);
  const [notes, setNotes] = useState(season.notes ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!name.trim()) return setErrors({ name: "Give the season a name." });

    if (!startDate) return setErrors({ startDate: "Choose when the season starts." });

    try {
      await updateSeason.mutateAsync({
        id: season.id,
        name: name.trim(),
        notes: notes.trim() || null,
        ...(startDate !== season.startDate ? { startDate } : {}),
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Edit {season.name}</DialogTitle>
          <DialogDescription>
            Rename it, change its notes, or correct when it started. Work already posted in it keeps the start on or
            before its first date.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-5">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <Field id="edit-name" label="Season name" error={errors.name}>
            <Input
              {...fieldProps("edit-name", errors.name)}
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field
            id="edit-start"
            label="Starts on"
            error={errors.startDate}
            description={startHint(startDate, { lastEnd, lastName, firstPosting: null })}
          >
            <DateField
              {...fieldProps("edit-start", errors.startDate)}
              value={startDate}
              onChange={(value) => setStartDate(value)}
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
          <FormActions>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateSeason.isPending}>
              {updateSeason.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Save
            </Button>
          </FormActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type StepState = "done" | "current" | "blocked" | "todo";

const STEP_STYLE: Record<StepState, { pill: string; dot: string }> = {
  done: { pill: "border-success/30 bg-success-soft text-success", dot: "bg-success text-primary-foreground" },
  current: { pill: "border-primary/25 bg-primary-soft text-foreground", dot: "bg-primary text-primary-foreground" },
  blocked: { pill: "border-warning/40 bg-warning-soft text-warning", dot: "bg-warning text-primary-foreground" },
  todo: { pill: "border-border bg-card text-muted-foreground", dot: "bg-muted text-muted-foreground" },
};

/** Progress through the steps of ending a season, as pills. */
function Steps({ steps }: { steps: { label: string; state: StepState }[] }) {
  return (
    <ol aria-label="Steps" className="flex flex-wrap gap-2">
      {steps.map((step, index) => (
        <li
          key={index}
          aria-current={step.state === "current" || step.state === "blocked" ? "step" : undefined}
          className={cn(
            "flex h-7 items-center gap-1.5 rounded-full border pr-3 pl-1 text-xs font-medium",
            STEP_STYLE[step.state].pill,
          )}
        >
          <span
            aria-hidden
            className={cn(
              "grid size-5 place-items-center rounded-full text-[11px] font-semibold",
              STEP_STYLE[step.state].dot,
            )}
          >
            {step.state === "done" ? <Check className="size-3" /> : index + 1}
          </span>
          {step.label}
        </li>
      ))}
    </ol>
  );
}

/** One thing that stops the season from ending, with the page to fix it on. */
function Blocker({ title, detail, href }: { title: string; detail: string; href: string }) {
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1 rounded-lg border border-warning/40 bg-warning-soft/70 px-4 py-3">
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <p className="text-muted-foreground">{detail}</p>
      </div>
      <Button
        variant="outline"
        size="sm"
        render={<Link href={href} />}
        nativeButton={false}
        className="ml-7 sm:ml-0"
      >
        Open in app
        <ArrowRight aria-hidden />
      </Button>
    </li>
  );
}

/** One piece of work still in hand: it carries on into the next season (nothing blocks). */
function InHandRow({ value, label, href }: { value: string; label: string; href: string }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
      <span className="min-w-16 font-semibold tabular-nums">{value}</span>
      <span className="min-w-0 flex-1 text-muted-foreground">{label}</span>
      <Button variant="outline" size="xs" render={<Link href={href} />} nativeButton={false}>
        Open in app
        <ArrowRight aria-hidden />
      </Button>
    </li>
  );
}

/** Whole days from one YYYY-MM-DD to another (UTC dates, so no daylight-saving drift). */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

interface InHandItem {
  value: string;
  label: string;
  href: string;
}

/**
 * Ends the open season on the day chosen (today by default): fix what blocks it, look over the work that carries on, review the
 * cutting pay it settles and what the season did, confirm. Then: its summary, or start the next one.
 */
function EndDialog({
  season,
  onOpenChange,
  onStartNext,
}: {
  season: Season;
  onOpenChange: (open: boolean) => void;
  onStartNext?: () => void;
}) {
  const { data: user } = useCurrentUser();
  const endSeason = useEndSeason();
  const check = useCloseCheck(season.id, true);
  const seePay = hasPermission(user, "payments.view");
  const masters = useCuttingMasters(seePay ? season.id : null, true);
  const [payAtCut, setPayAtCut] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [ended, setEnded] = useState<Season | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [endError, setEndError] = useState<string | undefined>();
  // Only what was checked since the wizard opened: a cached check can miss work posted since.
  const data = check.isFetchedAfterMount ? check.data : undefined;
  // Today by default (the start day for a season that has not started); any later day can be chosen.
  const [chosenEnd, setChosenEnd] = useState<string | null>(null);
  const endDate = chosenEnd ?? data?.end.suggested ?? "";
  const earliestEnd = data
    ? [season.startDate, data.end.lastPosting ?? season.startDate].sort().at(-1)!
    : season.startDate;
  const endProblem = !endDate
    ? "Choose the day the season ends."
    : endDate < earliestEnd
      ? earliestEnd === season.startDate
        ? `The season starts on ${formatDate(season.startDate)}: end it on that day or later.`
        : `Work is dated up to ${formatDate(earliestEnd)}: end the season on that day or later.`
      : undefined;
  const endDays = endDate && !endProblem ? daysBetween(season.startDate, endDate) + 1 : null;
  const missing = [...new Set(data?.cuttingPay.flatMap((person) => person.missingRates) ?? [])];
  const pendingPieces = sum(data?.cuttingPay ?? [], (person) => person.pending);
  const blocking = data
    ? data.blockers.length + (missing.length > 0 ? 1 : 0) + (pendingPieces > 0 && !payAtCut ? 1 : 0)
    : 0;
  const ready = Boolean(data) && blocking === 0 && !endProblem;
  const payRows = masters.isFetchedAfterMount ? masters.data : undefined;
  const rows = payRows?.filter((master) => !master.settled) ?? [];
  const figures = data?.figures;
  const inHand = data?.inHand;

  const submit = async () => {
    setError(null);

    try {
      setEnded(await endSeason.mutateAsync({ id: season.id, payAtCut, endDate }));
    } catch (caught) {
      const { fields, message } = apiErrors(caught);

      setEndError(fields.endDate);
      setError(fields.endDate ? null : message);
    }
  };

  // Work in hand now, each with the page that shows it; only what is there.
  const carries = [
    inHand &&
      inHand.toIssue > 0 && {
        value: n(inHand.toIssue),
        label: "pieces cut, not given for stitching yet",
        href: "/stitching",
      },
    inHand &&
      inHand.withTeams > 0 && {
        value: n(inHand.withTeams),
        label: "pieces with Jogadi teams and karigars",
        href: "/stitching",
      },
    inHand && inHand.inRework > 0 && { value: n(inHand.inRework), label: "pieces in rework", href: "/rework" },
    inHand &&
      inHand.toPack > 0 && { value: n(inHand.toPack), label: "good pieces waiting to be packed", href: "/packing" },
    inHand &&
      inHand.inGodown > 0 && { value: n(inHand.inGodown), label: "pieces in the godown", href: "/godown" },
    figures &&
      hasFabric(figures, "left") && { value: fabricText(figures, "left"), label: "fabric in store", href: "/fabric/ledger" },
    inHand &&
      inHand.pendingBills > 0 && {
        value: n(inHand.pendingBills),
        label:
          inHand.pendingBills === 1
            ? "fabric purchase still waiting for its bill"
            : "fabric purchases still waiting for their bill",
        href: "/fabric/purchases?billStatus=PENDING",
      },
    figures &&
      figures.payable !== null &&
      figures.payable > 0 && {
        value: wholeMoney(figures.payable),
        label: "owed to karigar, Jogadi and staff (before cutting pay)",
        href: "/karigar/payments?balance=owed",
      },
  ].filter((item): item is InHandItem => Boolean(item));

  if (ended) {
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <div className="grid justify-items-center gap-3 pt-2 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-success-soft text-success">
              <CircleCheck className="size-6" aria-hidden />
            </span>
            <DialogHeader className="items-center gap-1.5">
              <DialogTitle className="text-lg font-semibold">{ended.name} has ended</DialogTitle>
              <DialogDescription>
                Its records are locked and can only be read. Cutting pay is in each master&apos;s ledger. Nothing new
                can be posted until the next season starts.
              </DialogDescription>
            </DialogHeader>
          </div>
          <div className="mt-2 grid gap-2">
            {onStartNext ? (
              <Button onClick={onStartNext}>
                <CalendarPlus aria-hidden />
                Start the next season
              </Button>
            ) : null}
            <Button variant="outline" render={<Link href={`/seasons/${ended.id}`} />} nativeButton={false}>
              <ChartNoAxesColumn aria-hidden />
              View {ended.name} summary
            </Button>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="gap-1.5 border-b px-5 pt-5 pb-4 sm:px-6">
          <DialogTitle className="pr-10 text-lg font-semibold">End {season.name}</DialogTitle>
          <DialogDescription>
            Its records up to the end day will be locked and can only be read. Ending ahead of time also locks the days
            until then.
          </DialogDescription>
          <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-2">
            <Field id="end-date" label="Ends on" error={endError ?? (data ? endProblem : undefined)} className="w-52">
              <DateField
                {...fieldProps("end-date", endError ?? (data ? endProblem : undefined))}
                min={earliestEnd}
                value={endDate}
                disabled={!data}
                onChange={(value) => {
                  setChosenEnd(value);
                  setEndError(undefined);
                }}
              />
            </Field>
            {endDays ? (
              <p className="pb-2 text-[13px] text-muted-foreground">
                {formatDate(season.startDate)} → {formatDate(endDate)} ·{" "}
                <span className="font-semibold text-foreground">{plural(endDays, "day")}</span>
                {endDate > todayISO() ? " · ends ahead of today" : endDate < todayISO() ? " · ended earlier" : ""}
              </p>
            ) : null}
          </div>
          <div className="mt-2">
            <Steps
              steps={[
                {
                  label: !data ? "Fix blockers" : blocking > 0 ? `Fix blockers · ${n(blocking)} left` : "No blockers",
                  state: !data ? "current" : blocking > 0 ? "blocked" : "done",
                },
                { label: "Check open work", state: ready ? "done" : "todo" },
                { label: "Settle cutting pay", state: ready ? "done" : "todo" },
                { label: "Confirm", state: !ready ? "todo" : confirmed ? "done" : "current" },
              ]}
            />
          </div>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 content-start gap-7 overflow-y-auto px-5 py-5 text-[13px] sm:px-6">
          {error ? <FormAlert>{error}</FormAlert> : null}
          {check.isError ? (
            <ErrorState
              title="Could not check the season"
              error={check.error}
              onRetry={() => void check.refetch()}
              className="py-8"
            />
          ) : !data || !figures ? (
            <div className="grid gap-3" aria-busy>
              <Skeleton className="h-16 rounded-lg" />
              <Skeleton className="h-40 rounded-lg" />
            </div>
          ) : (
            <>
              <section className="grid gap-3">
                <StepHeading step={1} title="What stops the season from ending" />
                <ul className="grid gap-2">
                  {data.blockers.map((blocker) => (
                    <Blocker key={blocker.title} {...blocker} />
                  ))}
                  {missing.length > 0 ? (
                    <Blocker
                      title={`No cutting rate for ${missing.join(", ")}.`}
                      detail="Set the season rate so the cutting masters' pay is complete."
                      href="/karigar/cutting-pay?tab=rates"
                    />
                  ) : null}
                  {pendingPieces > 0 ? (
                    <li
                      className={cn(
                        "grid gap-2.5 rounded-lg border px-4 py-3",
                        payAtCut ? "bg-surface-subtle" : "border-warning/40 bg-warning-soft/70",
                      )}
                    >
                      <p className="flex items-start gap-3">
                        <AlertTriangle
                          className={cn("mt-0.5 size-4 shrink-0", payAtCut ? "text-muted-foreground" : "text-warning")}
                          aria-hidden
                        />
                        <span>
                          <span className="font-semibold">
                            {plural(pendingPieces, "cut piece")} {pendingPieces === 1 ? "is" : "are"} not stitched yet.
                          </span>{" "}
                          <span className="text-muted-foreground">
                            Pay them at the cut count, or keep the season open until they come back.
                          </span>
                        </span>
                      </p>
                      <label htmlFor="pay-at-cut" className="ml-7 flex cursor-pointer items-center gap-2.5">
                        <Checkbox
                          id="pay-at-cut"
                          checked={payAtCut}
                          onCheckedChange={(checked) => setPayAtCut(checked === true)}
                        />
                        <span className="font-medium">Pay pieces not stitched yet at the cut count</span>
                      </label>
                    </li>
                  ) : null}
                  {blocking === 0 && pendingPieces === 0 ? (
                    <li className="flex items-center gap-3 rounded-lg border border-success/30 bg-success-soft px-4 py-3">
                      <CircleCheck className="size-4 shrink-0 text-success" aria-hidden />
                      <span>
                        <span className="font-semibold">Nothing is blocking.</span>{" "}
                        <span className="text-muted-foreground">Every cutting is finalized and every rate is set.</span>
                      </span>
                    </li>
                  ) : null}
                </ul>
              </section>

              <section className="grid gap-3">
                <StepHeading
                  step={2}
                  title="Open work that carries on"
                  aside={carries.length > 0 ? "Nothing here blocks ending" : null}
                />
                {carries.length === 0 ? (
                  <p className="flex items-center gap-3 rounded-lg border border-success/30 bg-success-soft px-4 py-3">
                    <CircleCheck className="size-4 shrink-0 text-success" aria-hidden />
                    <span className="font-semibold">No open work: the next season starts clean.</span>
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border border-info/25 bg-info-soft/40">
                    {carries.map((item) => (
                      <InHandRow key={item.label} {...item} />
                    ))}
                  </ul>
                )}
                <p className="text-muted-foreground">
                  All of this moves into the next season as it is, marked &ldquo;Carried in&rdquo;. Nothing is copied,
                  reset or deleted. Clear what you can now (bills, packing, payments) so the season closes tidy.
                </p>
              </section>

              <section className="grid gap-3">
                <StepHeading
                  step={3}
                  title="Cutting masters' pay to be settled"
                  aside={data.cuttingPay.length > 0 && endDate ? `One earning entry per master, dated ${formatDate(endDate)}` : null}
                />
                {data.cuttingPay.length === 0 ? (
                  <p className="rounded-lg border border-dashed px-4 py-4 text-center text-muted-foreground">
                    No cutting master worked on season pay this season.
                  </p>
                ) : seePay && payRows ? (
                  <>
                    <div className="overflow-x-auto rounded-lg border">
                      <Table>
                        <TableHeader className="bg-surface-subtle">
                          <TableRow>
                            <TableHead className="text-xs">Cutting master</TableHead>
                            <TableHead className="text-right text-xs">Cut (C)</TableHead>
                            <TableHead className="text-right text-xs">Stitched (S)</TableHead>
                            <TableHead className="text-right text-xs">Earned</TableHead>
                            <TableHead className="text-right text-xs">Kharcha</TableHead>
                            <TableHead className="text-right text-xs">Nikla (to pay)</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {rows.map((master) => (
                            <TableRow key={master.karigar.id} className="text-[13px]">
                              <TableCell className="font-medium">
                                <Link
                                  href={`/karigar/cutting-pay?master=${master.karigar.id}`}
                                  className="text-link hover:underline"
                                >
                                  {master.karigar.name}
                                </Link>
                              </TableCell>
                              <TableCell className="text-right tabular-nums">{n(master.totals.cut)}</TableCell>
                              <TableCell className="text-right tabular-nums">{n(master.totals.stitched)}</TableCell>
                              <TableCell className="text-right tabular-nums">
                                {wholeMoney(Number(master.totals.earned))}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {wholeMoney(Number(master.totals.kharcha))}
                              </TableCell>
                              <TableCell className="text-right font-semibold tabular-nums">
                                {wholeMoney(Number(master.totals.net))}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                        <TableFooter>
                          <TableRow className="text-[13px] font-semibold">
                            <TableCell>Total</TableCell>
                            <TableCell className="text-right tabular-nums">
                              {n(sum(rows, (row) => row.totals.cut))}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {n(sum(rows, (row) => row.totals.stitched))}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {wholeMoney(sum(rows, (row) => Number(row.totals.earned)))}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {wholeMoney(sum(rows, (row) => Number(row.totals.kharcha)))}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {wholeMoney(sum(rows, (row) => Number(row.totals.net)))}
                            </TableCell>
                          </TableRow>
                        </TableFooter>
                      </Table>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-muted-foreground">
                        Nikla = opening balance + earned − kharcha. Season rates are fixed once the season ends.
                      </p>
                      <Button
                        variant="outline"
                        size="xs"
                        render={<Link href="/karigar/cutting-pay" />}
                        nativeButton={false}
                      >
                        See statements
                        <ArrowRight aria-hidden />
                      </Button>
                    </div>
                  </>
                ) : seePay && !masters.isError ? (
                  <Skeleton className="h-32 rounded-lg" />
                ) : (
                  <ul className="divide-y rounded-lg border">
                    {data.cuttingPay.map((person) => (
                      <li key={person.karigarId} className="flex items-center justify-between gap-2 px-4 py-2.5">
                        <span className="font-medium">{person.name}</span>
                        <span className="text-muted-foreground tabular-nums">
                          {person.missingRates.length > 0
                            ? "Rate missing"
                            : person.pending > 0
                              ? `${plural(person.pending, "piece")} not stitched`
                              : "Ready"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="grid gap-3">
                <StepHeading
                  step={4}
                  title={`${season.name} in numbers`}
                  aside={
                    <Button
                      variant="outline"
                      size="xs"
                      render={<Link href={`/seasons/${season.id}`} />}
                      nativeButton={false}
                    >
                      Full summary
                      <ArrowRight aria-hidden />
                    </Button>
                  }
                />
                <Metrics
                  items={[
                    { label: "Cut", value: n(figures.cut), hint: `${fabricText(figures, "used")} fabric used` },
                    { label: "Stitched", value: n(figures.stitched), hint: `of ${n(figures.cut)} cut` },
                    { label: "Packed", value: n(figures.packed), hint: `${n(figures.dispatched)} dispatched` },
                    figures.cost !== null
                      ? { label: "Cost booked", value: wholeMoney(figures.cost) }
                      : { label: "Fabric bought", value: fabricText(figures, "bought") },
                  ]}
                />
                <p className="text-muted-foreground">
                  These figures are saved with the season when it ends; its summary keeps them for good.
                </p>
              </section>
            </>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t bg-surface-subtle px-5 py-3.5 sm:px-6">
          <label
            htmlFor="end-confirm"
            className={cn(
              "flex basis-full items-center gap-2.5 text-[13px] sm:basis-auto",
              ready ? "cursor-pointer" : "cursor-not-allowed opacity-60",
            )}
          >
            <Checkbox
              id="end-confirm"
              disabled={!ready}
              checked={confirmed && ready}
              onCheckedChange={(checked) => setConfirmed(checked === true)}
            />
            I understand {season.name} will be locked.
          </label>
          <p aria-live="polite" className="text-xs text-muted-foreground sm:ml-auto">
            {data && blocking > 0 ? `Fix ${plural(blocking, "blocker")} to continue` : null}
          </p>
          <div className="ml-auto flex gap-2 sm:ml-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" disabled={endSeason.isPending || !ready || !confirmed} onClick={() => void submit()}>
              {endSeason.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Lock aria-hidden />}
              End {season.name}
            </Button>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

/** Reopens the season that ended last (Owner only): its cutting pay is taken back until it ends again. */
function ReopenDialog({ season, onOpenChange }: { season: Season; onOpenChange: (open: boolean) => void }) {
  const reopen = useReopenSeason();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const settled = season.figures?.cuttingPay ?? null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (reason.trim().length < 3) return setError("Enter a reason to reopen.");

    setError(undefined);

    try {
      await reopen.mutateAsync({ id: season.id, reason: reason.trim() });
      toast.success(`${season.name} is open again.`);
      onOpenChange(false);
    } catch (caught) {
      setFormError(apiErrors(caught).message);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Reopen {season.name}?</DialogTitle>
          <DialogDescription>Its dates open for posting again until you end it again.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-5">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <p className="flex gap-3 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-[13px]">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <span>
              The cutting pay settled at its end
              {settled ? (
                <>
                  , <span className="font-semibold">{wholeMoney(settled)}</span>,
                </>
              ) : null}{" "}
              is taken back until the season ends again.
            </span>
          </p>
          <Field id="reopen-reason" label="Reason" error={error}>
            <Textarea
              {...fieldProps("reopen-reason", error)}
              autoFocus
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <p className="text-[13px] text-muted-foreground">
            Only the last ended season can be reopened, and only before a newer one starts.
          </p>
          <FormActions>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={reopen.isPending}>
              {reopen.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Reopen season
            </Button>
          </FormActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- page blocks ----------

/** Work the open season took over from the one before and has not finished yet. */
function CarriedStrip({ season }: { season: Season }) {
  const summary = useSeasonSummary(season.id).data;

  if (!summary) return null;

  const work = (summary.sections.carried ?? []).filter((row) => row.leftNow > 0);
  const left = sum(work, (row) => row.leftNow);
  const fabrics = (summary.sections.fabric ?? []).filter((row) => row.opening > 0).length;
  const parts = [
    work.length > 0 && { strong: plural(work.length, "lot"), rest: "still active" },
    left > 0 && { strong: plural(left, "piece"), rest: "left to finish" },
    fabrics > 0 && { strong: plural(fabrics, "fabric"), rest: "in opening stock" },
  ].filter((part): part is { strong: string; rest: string } => Boolean(part));

  if (parts.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-info/25 bg-info-soft/60 px-4 py-3 text-[13px]">
      <Pill tone="info">
        <ArrowRight aria-hidden />
        Carried in
      </Pill>
      <p className="min-w-0 flex-1">
        {summary.previous ? `From ${summary.previous.name}: ` : "From before this season: "}
        {parts.map((part, index) => (
          <span key={part.rest}>
            {index > 0 ? " · " : null}
            <span className="font-semibold">{part.strong}</span> {part.rest}
          </span>
        ))}
      </p>
      <Button
        variant="outline"
        size="sm"
        render={<Link href={`/seasons/${season.id}#carried`} />}
        nativeButton={false}
      >
        See carried-in work
        <ArrowRight aria-hidden />
      </Button>
    </div>
  );
}

/** The open season: how long it has run, what it holds, and what the admin can do with it. */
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
  const carriedLots = useSeasonSummary(season.id).data?.lots.filter((lot) => lot.carriedIn && lot.carriesOn).length ?? 0;

  return (
    <section aria-labelledby="current-season" className="overflow-hidden rounded-xl border bg-card shadow-xs">
      <div className="grid gap-5 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              Current season
              <Pill tone="success" dot className="tracking-normal normal-case">
                Open
              </Pill>
            </p>
            <h2 id="current-season" className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
              {season.name}
            </h2>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {season.startDate > todayISO() ? (
                // A future start: nothing can be dated before it until that day.
                <>Starts {formatDate(season.startDate)} · not running yet</>
              ) : (
                <>
                  Started {formatDate(season.startDate)} ·{" "}
                  <span className="font-semibold text-foreground">{plural(season.days, "day")}</span> running
                </>
              )}
              {season.notes ? ` · ${season.notes}` : ""}
            </p>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {canManage ? (
              <Button variant="ghost" onClick={onEdit} aria-label={`Edit ${season.name}`}>
                <Pencil aria-hidden />
                Edit
              </Button>
            ) : null}
            <Button variant="outline" render={<Link href={`/seasons/${season.id}`} />} nativeButton={false}>
              View summary
            </Button>
            {canManage ? (
              <Button onClick={onEnd}>
                <Lock aria-hidden />
                End season…
              </Button>
            ) : null}
          </div>
        </div>

        {figures ? (
          <Metrics
            items={[
              {
                label: "Fabric in store",
                value: fabricText(figures, "left"),
                hint: `${fabricText(figures, "bought")} bought · ${fabricText(figures, "used")} used`,
              },
              {
                label: "Pieces in godown",
                value: n(figures.godownLeft),
                hint: `${n(figures.packed)} packed · ${n(figures.dispatched)} dispatched`,
              },
              {
                label: "Lots still open",
                value: n(figures.openLots),
                hint: carriedLots > 0 ? `${n(carriedLots)} carried in` : `${n(figures.cut)} pieces cut this season`,
              },
              figures.payable === null
                ? { label: "Stitched", value: n(figures.stitched), hint: `of ${n(figures.cut)} cut` }
                : { label: "Owed to people", value: wholeMoney(figures.payable), hint: "Karigar, Jogadi, cutting masters" },
            ]}
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy>
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-24 rounded-lg" />
            ))}
          </div>
        )}

        <CarriedStrip season={season} />
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t bg-surface-subtle/60 px-5 py-3 text-[13px] sm:px-6">
        <Button variant="outline" size="sm" render={<Link href="/karigar/cutting-pay" />} nativeButton={false}>
          <Scissors aria-hidden />
          Cutting pay
        </Button>
        {figures ? (
          <p className="text-muted-foreground tabular-nums">
            So far: <span className="font-semibold text-foreground">{n(figures.cut)}</span> cut ·{" "}
            <span className="font-semibold text-foreground">{n(figures.stitched)}</span> stitched ·{" "}
            <span className="font-semibold text-foreground">{n(figures.packed)}</span> packed ·{" "}
            <span className="font-semibold text-foreground">{n(figures.dispatched)}</span> dispatched
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** One ended season as a card: its dates and figures, its summary, and the app as it stood (read-only). */
function SeasonCard({ season, onReopen }: { season: Season; onReopen?: () => void }) {
  const figures = season.figures;
  const tiles = figures
    ? [
        { label: "Cut", value: n(figures.cut) },
        { label: "Stitched", value: n(figures.stitched) },
        { label: "Packed", value: n(figures.packed) },
        { label: "Dispatched", value: n(figures.dispatched) },
        figures.cost !== null
          ? { label: "Cost", value: compactMoney(figures.cost) }
          : { label: "Left in godown", value: n(figures.godownLeft) },
        figures.cuttingPay !== null
          ? { label: "Cutting pay", value: compactMoney(figures.cuttingPay) }
          : { label: "Lots carried on", value: n(figures.openLots) },
      ]
    : [];

  return (
    <li className="flex flex-col rounded-xl border bg-card p-4 shadow-xs transition-[border-color,box-shadow] duration-150 hover:border-foreground/20 hover:shadow-sm">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-surface-subtle text-muted-foreground">
          <Folder className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h4 className="truncate font-semibold">
            <Link
              href={`/seasons/${season.id}`}
              className="rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {season.name}
            </Link>
          </h4>
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatDate(season.startDate)} → {formatDate(season.endDate!)} · {plural(season.days, "day")}
          </p>
        </div>
        <Pill>
          <Lock aria-hidden />
          Ended
        </Pill>
      </div>

      {tiles.length > 0 ? (
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {tiles.map((tile) => (
            <div key={tile.label} className="min-w-0 rounded-lg bg-surface-subtle px-2.5 py-2">
              <dt className="truncate text-[11px] text-muted-foreground">{tile.label}</dt>
              <dd className="truncate text-sm font-semibold tabular-nums">{tile.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {season.closedBy ? (
        <p className="mt-2.5 text-xs text-muted-foreground">Ended by {season.closedBy}</p>
      ) : null}

      <div className="mt-auto pt-4">
      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        <Button size="sm" render={<Link href={`/seasons/${season.id}`} />} nativeButton={false}>
          <ChartNoAxesColumn aria-hidden />
          Season summary
        </Button>
        <Button
          size="sm"
          variant="outline"
          render={<Link href={`/dashboard?season=${seasonSlug(season)}`} />}
          nativeButton={false}
        >
          <FolderOpen aria-hidden />
          Open in app
        </Button>
        {onReopen ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={onReopen}
            aria-label={`Reopen ${season.name}`}
            className="ml-auto text-destructive hover:text-destructive"
          >
            <RotateCcw aria-hidden />
            Reopen…
          </Button>
        ) : null}
      </div>
      </div>
    </li>
  );
}

/** The seasons: the open one, and every ended one, kept for good. */
export function SeasonsPage() {
  const { data: user } = useCurrentUser();
  const seasons = useSeasons();
  const [dialog, setDialog] = useState<"start" | "edit" | "end" | "reopen" | null>(null);
  // The season being ended: kept after it closes, for the dialog's "ended" step.
  const [ending, setEnding] = useState<Season | null>(null);
  const [search, setSearch] = useState("");
  const canManage = hasPermission(user, "seasons.manage");
  const data = seasons.data;
  const current = data?.current ?? null;
  const past = data?.seasons.filter((season) => season.status === "CLOSED") ?? [];
  // Only the season that ended last can be reopened, and only while no other is open.
  const latest = current ? null : ([...past].sort((a, b) => b.number - a.number)[0] ?? null);
  const canReopen = hasPermission(user, "seasons.reopen") && latest !== null;
  const close = (open: boolean) => (open ? undefined : setDialog(null));
  const term = search.trim().toLowerCase();
  // Ended seasons by the year they started, newest first.
  const years = Object.entries(
    Object.groupBy(
      past.filter((season) => !term || season.name.toLowerCase().includes(term)),
      // The year in the user's calendar (BS seasons group by BS year).
      (season) => yearKey(season.startDate),
    ),
  ).sort(([a], [b]) => b.localeCompare(a));

  return (
    <RequirePermission permission="seasons.view" title="Seasons">
      <Page title="Seasons" description="Work is counted season by season.">
        {seasons.isError ? (
          <section className="rounded-xl border border-destructive/30 bg-card">
            <ErrorState title="Could not load the seasons" error={seasons.error} onRetry={() => void seasons.refetch()} />
          </section>
        ) : !data ? (
          <div className="grid gap-10" aria-busy>
            <Skeleton className="h-72 rounded-xl" />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 3 }, (_, index) => (
                <Skeleton key={index} className="h-36 rounded-xl" />
              ))}
            </div>
          </div>
        ) : (
          <div className="grid gap-10">
            {current ? (
              <CurrentSeason
                season={current}
                canManage={canManage}
                onEdit={() => setDialog("edit")}
                onEnd={() => {
                  setEnding(current);
                  setDialog("end");
                }}
              />
            ) : data.seasons.length === 0 ? (
              <section className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card px-4 py-14 text-center">
                <span className="mb-2 grid size-12 place-items-center rounded-xl bg-info-soft text-info">
                  <CalendarPlus className="size-5" aria-hidden />
                </span>
                <h2 className="text-lg font-semibold">Start your first season</h2>
                <p className="max-w-sm text-[13px] text-muted-foreground">
                  {canManage
                    ? "Work is then counted season by season. Until then nothing is locked."
                    : "An admin starts the first season. Until then nothing is locked."}
                </p>
                {canManage ? (
                  <Button className="mt-3" onClick={() => setDialog("start")}>
                    Start season
                  </Button>
                ) : null}
              </section>
            ) : (
              <NoSeasonBanner
                action={
                  canManage ? (
                    <Button size="sm" onClick={() => setDialog("start")}>
                      Start season
                    </Button>
                  ) : null
                }
              />
            )}

            {data.seasons.length > 0 ? (
              <section aria-labelledby="past-seasons" className="grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="past-seasons" className="text-lg font-semibold">
                    Past seasons
                    {past.length > 0 ? (
                      <span className="ml-2 text-sm font-normal text-muted-foreground tabular-nums">{past.length}</span>
                    ) : null}
                  </h2>
                  {past.length > 2 ? (
                    <InputGroup className="w-full bg-card sm:w-64">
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
                  <p className="rounded-xl border border-dashed bg-card px-4 py-8 text-center text-[13px] text-muted-foreground">
                    Ended seasons appear here, read-only, with everything posted in them.
                  </p>
                ) : years.length === 0 ? (
                  <p className="rounded-xl border border-dashed bg-card px-4 py-8 text-center text-[13px] text-muted-foreground">
                    No season matches “{search.trim()}”.
                  </p>
                ) : (
                  years.map(([year, list]) => (
                    <div key={year} className="grid gap-3">
                      <div className="flex items-center gap-3">
                        <h3 className="text-xs font-semibold text-muted-foreground tabular-nums">{year}</h3>
                        <span aria-hidden className="h-px flex-1 bg-border" />
                      </div>
                      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {(list ?? []).map((season) => (
                          <SeasonCard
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
            ) : null}
          </div>
        )}

        {dialog === "start" && data && canManage ? <StartDialog data={data} onOpenChange={close} /> : null}
        {dialog === "edit" && current ? (
          <EditDialog
            season={current}
            lastEnd={data?.next.lastEnd ?? null}
            lastName={data?.next.lastName ?? null}
            onOpenChange={close}
          />
        ) : null}
        {dialog === "end" && ending ? (
          <EndDialog
            season={ending}
            onOpenChange={close}
            onStartNext={canManage ? () => setDialog("start") : undefined}
          />
        ) : null}
        {dialog === "reopen" && latest ? <ReopenDialog season={latest} onOpenChange={close} /> : null}
      </Page>
    </RequirePermission>
  );
}
