"use client";

import { Eraser, Loader2, Plus, Wand2, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { FormDialog, FormSection } from "@/components/form/form-dialog";
import { SuggestInput } from "@/components/form/suggest-input";
import { DateField } from "@/components/ui/date-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { todayISO } from "@/features/fabric/lib/format";
import { useKarigarOptions } from "@/features/production/hooks/use-production";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import { useAvailableLots, useCreateIssue, useLotBalance, useTeams } from "../hooks/use-stitching";
import { issueNumber, pieces } from "../lib/format";
import type { BalanceRow } from "../types/stitching.types";
import { AssigneePicker, pickedIds, type Assignee } from "./assignee-picker";

const MAX_TEAMS = 10;

const WORK_SUGGESTIONS = [
  "Full stitching",
  "Overlock",
  "Collar attach",
  "Sleeve attach",
  "Side seam",
  "Hemming",
  "Buttoning",
];

// Bulk: one row per size, every colour together.
const lineKey = (row: Pick<BalanceRow, "size">) => row.size;

/** A team or karigar the pieces go to, with how many of each size they get (as typed). */
interface Slot {
  teamId: Assignee;
  quantities: Record<string, string>;
}

/** Stitching people first in the karigar list. */
const STITCHING_FIRST: readonly string[] = ["KARIGAR", "STITCHING_SUPERVISOR"];

const RATE = /^\d{1,5}(\.\d{1,2})?$/;

const count = (text: string | undefined) => (text?.trim() ? Number(text) : 0);

const emptySlot = (teamId: Assignee = ""): Slot => ({ teamId, quantities: {} });

/** Every waiting piece, divided as evenly as possible; the first teams take any remainder. */
function divideAll(rows: BalanceRow[], slots: Slot[]): Slot[] {
  return slots.map((slot, index) => ({
    ...slot,
    quantities: Object.fromEntries(
      rows.map((row) => {
        const share = Math.floor(row.unissued / slots.length) + (index < row.unissued % slots.length ? 1 : 0);

        return [lineKey(row), share > 0 ? String(share) : ""];
      }),
    ),
  }));
}

/**
 * Issue a lot's cut pieces to a Jogadi team, or divide them between several teams.
 * Each team gets its own issue number; all are posted together. Mount with a `key`.
 */
export function IssueDialog({
  defaultLotId = "",
  defaultTeamId = "",
  onOpenChange,
  onIssued,
}: {
  defaultLotId?: string;
  defaultTeamId?: string;
  onOpenChange: (open: boolean) => void;
  /** Called with the new issue's id when the pieces went to one team. */
  onIssued: (issueId: string) => void;
}) {
  const lots = useAvailableLots("");
  const teams = useTeams({ activeOnly: true, kind: "JOGADI" });
  const karigars = useKarigarOptions(undefined, "STITCHING");
  const create = useCreateIssue();
  const [lotId, setLotId] = useState(defaultLotId);
  const [operation, setOperation] = useState("Full stitching");
  const [rate, setRate] = useState("");
  const [issueDate, setIssueDate] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [slots, setSlots] = useState<Slot[]>([emptySlot(defaultTeamId ? `team:${defaultTeamId}` : "")]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const balance = useLotBalance(lotId || undefined);

  const waiting = (balance.data?.rows ?? []).filter((row) => row.unissued > 0);
  const lot = lots.data?.find((item) => item.id === lotId);

  const lotItems = (lots.data ?? []).map((item) => ({
    value: item.id,
    label: `${item.lotNumber} · ${item.articleName}`,
  }));

  const people = [...(karigars.data ?? [])].sort(
    (a, b) =>
      Number(STITCHING_FIRST.includes(b.category)) - Number(STITCHING_FIRST.includes(a.category)) ||
      a.name.localeCompare(b.name),
  );
  const pickedNames = (assignee: Assignee) =>
    people.filter((person) => pickedIds(assignee).includes(person.id)).map((person) => person.name);
  const teamName = (assignee: Assignee) =>
    assignee.startsWith("team:")
      ? (teams.data?.find((team) => `team:${team.id}` === assignee)?.name ?? "")
      : pickedNames(assignee).join(", ");
  const divided = slots.length > 1;
  // One submission, one key: a retry after a lost reply cannot issue the pieces twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  /** Everyone an assignment pays: the team's members, or the workers ticked. */
  const namesIn = (assignee: Assignee) =>
    assignee.startsWith("team:")
      ? (teams.data?.find((team) => `team:${team.id}` === assignee)?.members.map((member) => member.name) ?? [])
      : pickedNames(assignee);
  const allNames = slots.flatMap((slot) => namesIn(slot.teamId));
  const repeated = [...new Set(allNames.filter((name, index) => allNames.indexOf(name) !== index))];

  const slotTotal = (slot: Slot) =>
    waiting.reduce((sum, row) => sum + Math.max(0, count(slot.quantities[lineKey(row)]) || 0), 0);

  const total = slots.reduce((sum, slot) => sum + slotTotal(slot), 0);

  const leftOf = (row: BalanceRow) =>
    row.unissued - slots.reduce((sum, slot) => sum + (count(slot.quantities[lineKey(row)]) || 0), 0);

  const anyEntered = slots.some((slot) => Object.values(slot.quantities).some((value) => value.trim() !== ""));

  const updateSlot = (index: number, patch: Partial<Slot>) =>
    setSlots((current) => current.map((slot, at) => (at === index ? { ...slot, ...patch } : slot)));

  const setQuantity = (index: number, key: string, value: string) =>
    setSlots((current) =>
      current.map((slot, at) => (at === index ? { ...slot, quantities: { ...slot.quantities, [key]: value } } : slot)),
    );

  const toggleAll = () =>
    setSlots((current) => (anyEntered ? current.map((slot) => emptySlot(slot.teamId)) : divideAll(waiting, current)));

  const submit = async () => {
    setFormError(null);

    const next: Record<string, string> = {};

    if (!lotId) next.lotId = "Choose a lot.";

    if (!operation.trim()) next.operation = "Enter the work, e.g. Full stitching.";

    if (rate.trim() && !RATE.test(rate.trim())) next.rate = "Enter the rate per piece, e.g. 12.50, or leave it blank.";

    slots.forEach((slot, index) => {
      if (!slot.teamId) next[`team.${index}`] = "Choose a saved team or workers.";
      else if (slots.findIndex((other) => other.teamId === slot.teamId) !== index)
        next[`team.${index}`] = "Chosen twice.";
      else if (divided && lotId && slotTotal(slot) === 0) next[`team.${index}`] = "Give them some pieces.";
    });

    for (const row of waiting) {
      const key = lineKey(row);
      const typed = slots.map((slot) => count(slot.quantities[key]));

      if (typed.some((value) => !Number.isInteger(value) || value < 0)) next[key] = "Whole pieces only.";
      else if (leftOf(row) < 0) next[key] = `${-leftOf(row)} more than waiting.`;
    }

    if (lotId && total === 0) next.lines = "Enter how many pieces to issue, or use Issue all.";

    setErrors(next);

    if (Object.keys(next).length > 0) return;

    const sent = slots.map((slot) => ({
      teamId: slot.teamId,
      rows: waiting.filter((row) => count(slot.quantities[lineKey(row)]) > 0),
      slot,
    }));

    try {
      const issues = await create.mutateAsync({
        idempotencyKey,
        lotId,
        operation: operation.trim(),
        rate: rate.trim() ? Number(rate) : null,
        issueDate,
        notes: notes.trim() || null,
        teams: sent.map((entry) => ({
          ...(entry.teamId.startsWith("team:")
            ? { teamId: entry.teamId.slice("team:".length) }
            : entry.teamId.startsWith("group:")
              ? { karigarIds: pickedIds(entry.teamId) }
              : { karigarId: entry.teamId.slice("karigar:".length) }),
          lines: entry.rows.map((row) => ({
            sizeLabel: row.size,
            quantity: count(entry.slot.quantities[lineKey(row)]),
          })),
        })),
      });

      toast.success(
        issues.length === 1
          ? `${issueNumber(issues[0]!.number)}: ${pieces(total)} issued to ${issues[0]!.team.name}.`
          : `${pieces(total)} divided ${issues.length} ways: ${issues.map((issue) => `${issueNumber(issue.number)} ${issue.team.name}`).join(", ")}.`,
      );

      if (issues.length === 1) onIssued(issues[0]!.id);

      onOpenChange(false);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;

      // Errors come back on the sent arrays; map them to the team and the size on screen.
      const mapped = Object.fromEntries(
        Object.entries(apiError?.details ?? {}).map(([path, messages]) => {
          const line = /^teams\.(\d+)\.lines\.(\d+)\./.exec(path);
          const team = /^teams\.(\d+)\.(?:teamId|karigarIds)/.exec(path);
          const row = line ? sent[Number(line[1])]?.rows[Number(line[2])] : undefined;

          return [row ? lineKey(row) : team ? `team.${team[1]}` : path, messages[0] ?? ""];
        }),
      );

      setErrors(mapped);
      setFormError(apiError?.message ?? "Could not issue the pieces.");
    }
  };

  return (
    <FormDialog
      title="Issue to Jogadi"
      description="Hand cut pieces of one lot to a team or to chosen workers. Only pieces still waiting can be issued."
      size={divided ? "xl" : "lg"}
      onOpenChange={onOpenChange}
      onSubmit={() => void submit()}
      summary={
        total > 0 ? (
          <>
            <strong className="text-foreground tabular-nums">{pieces(total)}</strong> to issue
            {divided ? `, divided ${slots.length} ways` : ""}
          </>
        ) : (
          "Nothing entered yet"
        )
      }
      actions={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {divided ? "Issue divided" : "Issue pieces"}
          </Button>
        </>
      }
    >
          {formError ? (
            <div>
              <FormAlert>{formError}</FormAlert>
            </div>
          ) : null}

          <FormSection step={1} title="Lot and work">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="issue-lot"
              label="Lot"
              error={errors.lotId}
              description={lot ? lot.articleName : undefined}
            >
              <Select
                items={lotItems}
                value={lotId || null}
                onValueChange={(value) => {
                  setLotId(value ?? "");
                  setSlots((current) => current.map((slot) => emptySlot(slot.teamId)));
                }}
              >
                <SelectTrigger id="issue-lot" className="w-full" aria-invalid={errors.lotId ? true : undefined}>
                  <SelectValue placeholder={lots.isLoading ? "Loading…" : "Choose a lot with cut pieces"} />
                </SelectTrigger>
                <SelectContent>
                  {(lots.data ?? []).map((item) => (
                    <SelectItem
                      key={item.id}
                      value={item.id}
                      description={
                        <>
                          {item.articleName} · {pieces(item.available)} waiting
                        </>
                      }
                    >
                      {item.lotNumber}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {lots.data?.length === 0 ? (
                <p className="text-xs text-muted-foreground">No cut pieces are waiting. Finalize a cutting first.</p>
              ) : null}
            </Field>
            <Field id="issue-operation" label="Work" error={errors.operation}>
              <SuggestInput
                {...fieldProps("issue-operation", errors.operation)}
                suggestions={WORK_SUGGESTIONS}
                value={operation}
                onChange={setOperation}
                placeholder="e.g. Full stitching"
                maxLength={60}
              />
            </Field>
            <Field
              id="issue-rate"
              label="Rate per piece"
              error={errors.rate}
              description="Optional. Leave blank if not fixed yet; set it later in Edit issue."
            >
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>Rs</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  {...fieldProps("issue-rate", errors.rate)}
                  inputMode="decimal"
                  placeholder="e.g. 12.50"
                  className="text-right tabular-nums"
                  value={rate}
                  onChange={(event) => setRate(event.target.value)}
                />
              </InputGroup>
            </Field>
            <Field id="issue-date" label="Date">
              <DateField
                id="issue-date"
                max={todayISO()}
                value={issueDate}
                onChange={(value) => setIssueDate(value)}
              />
            </Field>
          </div>
          </FormSection>

          <FormSection
            step={2}
            title={divided ? "Divide between assignments" : "Who does the work"}
            hint="A saved Jogadi team, one karigar, or workers chosen for this work only."
          >
          <div className="grid gap-2">
            <div className="grid gap-2 sm:grid-cols-2">
              {slots.map((slot, index) => {
                const error = errors[`team.${index}`];
                const team = teams.data?.find((item) => `team:${item.id}` === slot.teamId);
                const person = people.find((item) => `karigar:${item.id}` === slot.teamId);

                return (
                  <div key={index} className="grid gap-1">
                    <div className="flex items-center gap-1.5">
                      <AssigneePicker
                        value={slot.teamId}
                        onChange={(teamId) => updateSlot(index, { teamId })}
                        teams={teams.data ?? []}
                        people={people}
                        taken={slots.map((other) => other.teamId)}
                        multiple
                        invalid={Boolean(error)}
                        loading={teams.isLoading || karigars.isLoading}
                        teamsHref="/teams?kind=JOGADI"
                        aria-label={divided ? `Assignment ${index + 1}` : "Saved team or workers"}
                      />
                      {divided ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${teamName(slot.teamId) || `assignment ${index + 1}`}`}
                          onClick={() => setSlots((current) => current.filter((_, at) => at !== index))}
                        >
                          <X aria-hidden />
                        </Button>
                      ) : null}
                    </div>
                    <p className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>
                      {error ||
                        (team
                          ? team.members.map((member) => member.name).join(", ")
                          : person
                            ? "Working alone"
                            : slot.teamId
                              ? `${pickedIds(slot.teamId).length} workers, for this work only`
                              : "")}
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {slots.length < Math.min(MAX_TEAMS, (teams.data?.length ?? 0) + people.length) ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setSlots((current) => [...current, emptySlot()])}
                >
                  <Plus aria-hidden />
                  {divided ? "Add another assignment" : "Divide between assignments"}
                </Button>
              ) : null}
              {repeated.length > 0 ? (
                <p className="text-xs text-amber-700 dark:text-amber-400" role="status">
                  {repeated.join(", ")} {repeated.length === 1 ? "is" : "are"} in more than one assignment. Each is paid
                  separately.
                </p>
              ) : null}
              {teams.data?.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No saved teams: choose workers, or{" "}
                  <Link href="/teams?kind=JOGADI" className="text-link hover:underline">
                    create a team
                  </Link>
                  .
                </p>
              ) : null}
            </div>
          </div>
          </FormSection>

          <FormSection
            step={3}
            title="Pieces"
            hint={lot ? `${pieces(lot.available)} of ${lot.lotNumber} waiting for stitching` : undefined}
            aside={
              lotId && waiting.length > 0 ? (
                <Button type="button" variant="outline" size="sm" onClick={toggleAll}>
                  {anyEntered ? <Eraser aria-hidden /> : <Wand2 aria-hidden />}
                  {anyEntered ? "Clear all" : divided ? "Divide all equally" : "Issue all waiting"}
                </Button>
              ) : undefined
            }
          >
              {!lotId ? (
                <p className="rounded-lg border border-dashed px-4 py-6 text-center text-[13px] text-muted-foreground">
                  Choose a lot above to see its sizes.
                </p>
              ) : null}
              {!lotId ? null : balance.isLoading ? (
                <Skeleton className="h-28" />
              ) : waiting.length === 0 ? (
                <p className="rounded-md bg-muted px-3 py-2 text-[13px] text-muted-foreground">
                  Every cut piece of this lot has been issued.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-[13px]">
                    <thead className="bg-muted/40 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">Size</th>
                        <th className="px-3 py-2 text-right font-medium">Waiting</th>
                        {slots.map((slot, index) => (
                          <th key={index} className="w-28 px-2 py-2 text-right font-medium">
                            {divided ? teamName(slot.teamId) || `Team ${index + 1}` : "Issue"}
                          </th>
                        ))}
                        <th className="px-3 py-2 text-right font-medium">Left</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {waiting.map((row) => {
                        const key = lineKey(row);
                        const left = leftOf(row);
                        const error = errors[key];
                        const label = `Size ${row.size}`;

                        return (
                          <tr key={key} className="align-top">
                            <td className="px-3 py-2 font-medium">
                              {row.size}
                              <span className="ml-1.5 text-xs font-normal text-muted-foreground">all colours</span>
                              {error ? <p className="mt-0.5 font-normal text-destructive">{error}</p> : null}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">{row.unissued}</td>
                            {slots.map((slot, index) => (
                              <td key={index} className="px-2 py-1.5">
                                <Input
                                  aria-label={
                                    divided
                                      ? `${teamName(slot.teamId) || `Team ${index + 1}`}, ${label}`
                                      : `Issue ${label}`
                                  }
                                  aria-invalid={error ? true : undefined}
                                  inputMode="numeric"
                                  placeholder="0"
                                  className="h-8 text-right tabular-nums"
                                  value={slot.quantities[key] ?? ""}
                                  onChange={(event) => setQuantity(index, key, event.target.value)}
                                />
                              </td>
                            ))}
                            <td
                              className={cn(
                                "px-3 py-2 text-right tabular-nums",
                                left < 0 ? "font-semibold text-destructive" : left === 0 ? "text-muted-foreground" : "",
                              )}
                            >
                              {left}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    {divided ? (
                      <tfoot className="border-t bg-muted/30 text-xs">
                        <tr>
                          <td className="px-3 py-2 font-medium" colSpan={2}>
                            Each team gets
                          </td>
                          {slots.map((slot, index) => (
                            <td key={index} className="px-2 py-2 text-right font-semibold tabular-nums">
                              {slotTotal(slot)}
                            </td>
                          ))}
                          <td />
                        </tr>
                      </tfoot>
                    ) : null}
                  </table>
                </div>
              )}
              {errors.lines ? <p className="text-xs text-destructive">{errors.lines}</p> : null}
          </FormSection>

          <Field id="issue-notes" label="Notes" description="Optional">
            <Textarea
              id="issue-notes"
              rows={2}
              maxLength={500}
              placeholder="e.g. Use black thread; return by Friday"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
    </FormDialog>
  );
}
