"use client";

import { CheckCheck, Eraser, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { FormDialog, FormSection } from "@/components/form/form-dialog";
import { DateField } from "@/components/ui/date-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { todayISO } from "@/features/fabric/lib/format";
import { useKarigarOptions } from "@/features/production/hooks/use-production";
import { moneyText } from "@/features/production/lib/format";
import { ApiError } from "@/lib/api-client";

import { useEditReceipt, useReceive, useRejectReasons } from "../hooks/use-stitching";
import { lineLabel, pieces, previewSplit, receiptNumber, toPaisa } from "../lib/format";
import type { IssueDetail, IssueLine, Receipt, SplitMethod } from "../types/stitching.types";

interface LineValues {
  good: string;
  rework: string;
  reject: string;
  reason: string;
  other: string;
}

const count = (text: string) => (text.trim() === "" ? 0 : Number(text));

const text = (pieces: number | undefined) => (pieces ? String(pieces) : "");

const METHODS: { value: SplitMethod; label: string }[] = [
  { value: "EQUAL", label: "Equally" },
  { value: "PERCENT", label: "By share %" },
  { value: "AMOUNT", label: "By amount" },
];

/** Someone this receipt can pay: on the issue's roster, or added for this receipt only. */
interface Payee {
  karigarId: string;
  name: string;
  added: boolean;
  included: boolean;
}

/**
 * Receive stitched pieces of one issue: Good, Rework, Reject per line, who is paid for this
 * receipt and how their pay is split. The next receipt starts from the issue's roster again.
 * With `editing`, it corrects that receipt instead: its lines, people and split come prefilled, and
 * saving replaces it under the same number.
 */
export function ReceiveDialog({
  issue,
  editing,
  onOpenChange,
}: {
  issue: IssueDetail;
  editing?: Receipt;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: user } = useCurrentUser();
  const reasons = useRejectReasons();
  const receive = useReceive();
  const edit = useEditReceipt();
  const saving = receive.isPending || edit.isPending;
  const canSeeMoney = hasPermission(user, "costing.view");
  const own = (line: IssueLine) =>
    editing?.lines.find((row) => row.colour === line.colour && row.sizeLabel === line.sizeLabel);
  // Correcting a receipt: its own pieces count as still with the team.
  const open = issue.lines
    .map((line) => ({ ...line, outstanding: line.outstanding + (own(line)?.received ?? 0) }))
    .filter((line) => line.outstanding > 0);
  // A receipt from before people were kept per receipt has none: start from the issue's roster.
  const people = editing?.participants.length ? editing.participants : null;
  const [date, setDate] = useState(editing?.date ?? todayISO());

  const [values, setValues] = useState<Record<string, LineValues>>(
    Object.fromEntries(
      open.map((line) => {
        const was = own(line);
        const other = was?.rejectReason?.startsWith("Other: ") ? was.rejectReason.slice(7) : "";

        return [
          line.id,
          {
            good: text(was?.good),
            rework: text(was?.rework),
            reject: text(was?.reject),
            reason: other ? "Other" : (was?.rejectReason ?? ""),
            other,
          },
        ];
      }),
    ),
  );

  const [method, setMethod] = useState<SplitMethod>(editing?.splitMethod ?? issue.splitMethod);

  const [shares, setShares] = useState<Record<string, string>>(
    people
      ? Object.fromEntries(people.map((person) => [person.karigarId, person.percent?.toString() ?? ""]))
      : Object.fromEntries(issue.members.map((member) => [member.karigarId, member.sharePercent?.toString() ?? ""])),
  );

  const [amounts, setAmounts] = useState<Record<string, string>>(
    Object.fromEntries((people ?? []).flatMap((person) => (person.amount ? [[person.karigarId, person.amount]] : []))),
  );
  const [payees, setPayees] = useState<Payee[]>(
    people
      ? people.map((person) => ({
          karigarId: person.karigarId,
          name: person.name,
          added: person.source === "ADDED",
          included: person.included,
        }))
      : issue.members.map((member) => ({ karigarId: member.karigarId, name: member.name, added: false, included: true })),
  );
  const workers = useKarigarOptions(undefined, "STITCHING");
  const addable = (workers.data ?? []).filter((person) => !payees.some((payee) => payee.karigarId === person.id));
  const paid = payees.filter((payee) => payee.included);
  // One submission, one key: a retry after a lost reply cannot record the receipt twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const set = (id: string, patch: Partial<LineValues>) =>
    setValues((current) => ({
      ...current,
      [id]: { ...current[id]!, ...patch },
    }));

  const anyEntered = open.some((line) => {
    const value = values[line.id]!;

    return [value.good, value.rework, value.reject].some((text) => text.trim() !== "");
  });

  const good = open.reduce((sum, line) => sum + count(values[line.id]!.good), 0);
  const rework = open.reduce((sum, line) => sum + count(values[line.id]!.rework), 0);
  const reject = open.reduce((sum, line) => sum + count(values[line.id]!.reject), 0);
  const ratePaisa = issue.rate === null ? null : toPaisa(issue.rate);
  const totalPaisa = ratePaisa === null ? null : good * ratePaisa;

  // Only the people ticked are paid; someone unticked keeps what was typed but gets nothing.
  const weights =
    method === "EQUAL"
      ? paid.map(() => 1)
      : paid.map((payee) => Math.round(Number(shares[payee.karigarId] || 0) * 100));

  const shareTotal = weights.reduce((sum, weight) => sum + weight, 0);
  const split = totalPaisa === null || paid.length === 0 ? null : previewSplit(totalPaisa, weights);
  const preview = split ? new Map(paid.map((payee, index) => [payee.karigarId, split[index] ?? 0])) : null;
  const amountTotal = paid.reduce((sum, payee) => sum + (toPaisa(amounts[payee.karigarId] || "0") ?? 0), 0);

  const submit = async () => {
    setFormError(null);

    const next: Record<string, string> = {};

    for (const line of open) {
      const value = values[line.id]!;
      const numbers = [value.good, value.rework, value.reject].map(count);
      const received = numbers.reduce((sum, number) => sum + number, 0);

      if (numbers.some((number) => !Number.isInteger(number) || number < 0)) next[line.id] = "Whole pieces only.";
      else if (received > line.outstanding) next[line.id] = `${received} entered; the team holds ${line.outstanding}.`;
      else if (count(value.reject) > 0 && !value.reason) next[`${line.id}.reason`] = "Choose why.";
      else if (value.reason === "Other" && count(value.reject) > 0 && !value.other.trim())
        next[`${line.id}.reason`] = "Say what was wrong.";
    }

    if (good + rework + reject === 0) next.lines = "Enter the pieces received.";

    if (good + rework > 0 && paid.length === 0) next.split = "Tick at least one person to pay.";
    else if (method === "PERCENT" && shareTotal !== 10_000)
      next.split = `Shares add up to ${(shareTotal / 100).toFixed(2)}%; make them 100%.`;

    if (method === "AMOUNT" && totalPaisa !== null && amountTotal !== totalPaisa) {
      next.split = `Amounts add up to ${moneyText(amountTotal / 100)}; the team earned ${moneyText(totalPaisa / 100)}.`;
    }

    setErrors(next);

    if (Object.keys(next).length > 0) return;

    try {
      const body = {
        receiptDate: date,
        notes: null,
        lines: open.map((line) => {
          const value = values[line.id]!;

          return {
            issueLineId: line.id,
            good: count(value.good),
            rework: count(value.rework),
            reject: count(value.reject),
            rejectReason:
              count(value.reject) > 0
                ? value.reason === "Other"
                  ? `Other: ${value.other.trim()}`
                  : value.reason
                : null,
          };
        }),
        // Rate pending: who is paid is saved now; the money is posted when the rate is set.
        splitMethod: method,
        participants: payees.map((payee) => ({
          karigarId: payee.karigarId,
          included: payee.included,
          percent: payee.included && method === "PERCENT" ? Number(shares[payee.karigarId] || 0) : null,
          amount: payee.included && method === "AMOUNT" ? Number(amounts[payee.karigarId] || 0) : null,
        })),
      };
      const updated = editing
        ? await edit.mutateAsync({ id: editing.id, ...body })
        : await receive.mutateAsync({ issueId: issue.id, idempotencyKey, ...body });
      const number = editing?.number ?? updated.receipts.at(-1)?.number;

      toast.success(
        `${number ? receiptNumber(number) : "Receipt"}${editing ? " corrected" : ""}: ${pieces(good)} Good${rework ? `, ${rework} rework` : ""}${reject ? `, ${reject} rejected` : ""}.`,
      );
      onOpenChange(false);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;

      setFormError(apiError?.message ?? (editing ? "Could not save the changes." : "Could not record the receipt."));
    }
  };

  const reasonItems = (reasons.data ?? []).map((reason) => ({
    value: reason,
    label: reason,
  }));

  return (
    <FormDialog
      title={editing ? `Edit ${receiptNumber(editing.number)}` : `Receive from ${issue.team.name}`}
      description={
        editing
          ? "Correct what came back and who is paid. The pay already posted is taken back and the corrected pay posted, under the same number."
          : `${issue.lot.lotNumber} · ${issue.lot.articleName} · ${issue.operation}`
      }
      size="xl"
      onOpenChange={onOpenChange}
      onSubmit={() => void submit()}
      summary={
        good + rework + reject > 0 ? (
          <>
            <strong className="text-foreground tabular-nums">{pieces(good + rework + reject)}</strong> received
          </>
        ) : (
          "Nothing counted yet"
        )
      }
      actions={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {editing ? "Save changes" : "Record receipt"}
          </Button>
        </>
      }
    >
          {formError ? (
            <div>
              <FormAlert>{formError}</FormAlert>
            </div>
          ) : null}

          <FormSection
            step={1}
            title="What came back"
            hint="Good is paid now. Rework goes to the rework list. Reject is written off with a reason."
          >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Field id="receive-date" label="Date">
              <DateField
                id="receive-date"
                max={todayISO()}
                value={date}
                onChange={(value) => setDate(value)}
                className="w-44"
              />
            </Field>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setValues(
                  Object.fromEntries(
                    open.map((line) => [
                      line.id,
                      {
                        good: anyEntered ? "" : String(line.outstanding),
                        rework: "",
                        reject: "",
                        reason: "",
                        other: "",
                      },
                    ]),
                  ),
                )
              }
            >
              {anyEntered ? <Eraser aria-hidden /> : <CheckCheck aria-hidden />}
              {anyEntered ? "Clear all" : "All Good"}
            </Button>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[36rem] text-[13px]">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Size</th>
                  <th className="px-3 py-2 text-right font-medium">{editing ? "Can be received" : "With team"}</th>
                  <th className="w-24 px-2 py-2 text-right font-medium">Good</th>
                  <th className="w-24 px-2 py-2 text-right font-medium">Rework</th>
                  <th className="w-24 px-2 py-2 text-right font-medium">Reject</th>
                  <th className="w-48 px-3 py-2 text-left font-medium">Reject reason</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {open.map((line) => {
                  const value = values[line.id]!;
                  const label = line.colour ? lineLabel(line.colour, line.sizeLabel) : `Size ${line.sizeLabel}`;
                  const rejecting = count(value.reject) > 0;
                  const error = errors[line.id];
                  const reasonError = errors[`${line.id}.reason`];

                  return (
                    <tr key={line.id} className="align-top">
                      <td className="px-3 py-2 font-medium">
                        {label}
                        {error ? <p className="mt-1 font-normal text-destructive">{error}</p> : null}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{line.outstanding}</td>
                      {(["good", "rework", "reject"] as const).map((field) => (
                        <td key={field} className="px-2 py-1.5">
                          <Input
                            aria-label={`${field === "good" ? "Good" : field === "rework" ? "Rework" : "Reject"}, ${label}`}
                            aria-invalid={error ? true : undefined}
                            inputMode="numeric"
                            placeholder="0"
                            className="h-8 text-right tabular-nums"
                            value={value[field]}
                            onChange={(event) => set(line.id, { [field]: event.target.value })}
                          />
                        </td>
                      ))}
                      <td className="px-3 py-1.5">
                        {rejecting ? (
                          <div className="grid gap-1">
                            <Select
                              items={reasonItems}
                              value={value.reason || null}
                              onValueChange={(next) => set(line.id, { reason: next ?? "" })}
                            >
                              <SelectTrigger
                                className="h-8 w-full"
                                aria-label={`Reject reason, ${label}`}
                                aria-invalid={reasonError ? true : undefined}
                              >
                                <SelectValue placeholder="Choose why" />
                              </SelectTrigger>
                              <SelectContent>
                                {(reasons.data ?? []).map((reason) => (
                                  <SelectItem key={reason} value={reason}>
                                    {reason}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            {value.reason === "Other" ? (
                              <Input
                                aria-label={`What was wrong, ${label}`}
                                placeholder="What was wrong?"
                                className="h-8"
                                maxLength={150}
                                value={value.other}
                                onChange={(event) => set(line.id, { other: event.target.value })}
                              />
                            ) : null}
                            {reasonError ? <p className="text-xs text-destructive">{reasonError}</p> : null}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {errors.lines ? <p className="text-xs text-destructive">{errors.lines}</p> : null}
          </FormSection>

          <FormSection
            step={2}
            title={`Pay for ${pieces(good)} Good`}
            hint="Untick anyone who was away for this receipt; add anyone who helped."
          >
          <div className="grid gap-3 rounded-lg border bg-card p-3 sm:p-4">
              {issue.ratePending ? (
                <p className="text-[13px] text-muted-foreground">
                  The rate is still to be set: the people ticked here are paid for these pieces when it is.
                </p>
              ) : null}
              {/* Splitting by amount shows money, so it needs costing.view and a rate (the API re-checks). */}
              <SegmentedControl
                aria-label="Split the pay"
                value={method}
                options={canSeeMoney && !issue.ratePending ? METHODS : METHODS.slice(0, 2)}
                onValueChange={(next) => {
                  setMethod(next);

                  if (next === "AMOUNT" && preview) {
                    setAmounts(
                      Object.fromEntries(
                        [...preview].map(([karigarId, paisa]) => [karigarId, (paisa / 100).toFixed(2)]),
                      ),
                    );
                  }
                }}
              />
              <ul className="divide-y text-[13px]">
                {payees.map((member) => (
                  <li key={member.karigarId} className="flex items-center justify-between gap-3 py-1.5">
                    <label className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        aria-label={`Pay ${member.name}`}
                        checked={member.included}
                        onChange={(event) =>
                          setPayees((current) =>
                            current.map((payee) =>
                              payee.karigarId === member.karigarId
                                ? { ...payee, included: event.target.checked }
                                : payee,
                            ),
                          )
                        }
                      />
                      <span className={member.included ? "truncate" : "truncate text-muted-foreground line-through"}>
                        {member.name}
                      </span>
                      {member.added ? (
                        <button
                          type="button"
                          className="text-xs text-link hover:underline"
                          onClick={() =>
                            setPayees((current) => current.filter((payee) => payee.karigarId !== member.karigarId))
                          }
                        >
                          Remove<span className="sr-only"> {member.name}</span>
                        </button>
                      ) : null}
                    </label>
                    {!member.included ? (
                      <span className="text-xs text-muted-foreground">Not paid for this receipt</span>
                    ) : (
                    <span className="flex items-center gap-3">
                      {method === "PERCENT" ? (
                        <InputGroup className="w-28">
                          <InputGroupInput
                            aria-label={`Share, ${member.name}`}
                            inputMode="decimal"
                            className="h-8 text-right tabular-nums"
                            value={shares[member.karigarId] ?? ""}
                            onChange={(event) =>
                              setShares((current) => ({
                                ...current,
                                [member.karigarId]: event.target.value,
                              }))
                            }
                          />
                          <InputGroupAddon align="inline-end">
                            <InputGroupText>%</InputGroupText>
                          </InputGroupAddon>
                        </InputGroup>
                      ) : null}
                      {method === "AMOUNT" ? (
                        <InputGroup className="w-36">
                          <InputGroupAddon>
                            <InputGroupText>Rs</InputGroupText>
                          </InputGroupAddon>
                          <InputGroupInput
                            aria-label={`Amount, ${member.name}`}
                            inputMode="decimal"
                            className="h-8 text-right tabular-nums"
                            value={amounts[member.karigarId] ?? ""}
                            onChange={(event) =>
                              setAmounts((current) => ({
                                ...current,
                                [member.karigarId]: event.target.value,
                              }))
                            }
                          />
                        </InputGroup>
                      ) : preview ? (
                        <span className="w-24 text-right font-medium tabular-nums">
                          {moneyText((preview.get(member.karigarId) ?? 0) / 100)}
                        </span>
                      ) : null}
                    </span>
                    )}
                  </li>
                ))}
              </ul>
              {addable.length > 0 ? (
                <Select
                  items={addable.map((person) => ({ value: person.id, label: person.name }))}
                  value={null}
                  onValueChange={(id) => {
                    const person = addable.find((option) => option.id === id);

                    if (person) {
                      setPayees((current) => [
                        ...current,
                        { karigarId: person.id, name: person.name, added: true, included: true },
                      ]);
                    }
                  }}
                >
                  <SelectTrigger className="h-8 w-56" aria-label="Add worker">
                    <SelectValue placeholder="Add worker (this receipt only)" />
                  </SelectTrigger>
                  <SelectContent>
                    {addable.map((person) => (
                      <SelectItem key={person.id} value={person.id}>
                        {person.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              {totalPaisa !== null ? (
                <p className="text-right text-[13px]">
                  Team earns <strong className="tabular-nums">{moneyText(totalPaisa / 100)}</strong>
                  <span className="text-muted-foreground"> at {moneyText(issue.rate)} a piece</span>
                </p>
              ) : null}
              {errors.split ? <p className="text-xs text-destructive">{errors.split}</p> : null}
          </div>
          </FormSection>
    </FormDialog>
  );
}
