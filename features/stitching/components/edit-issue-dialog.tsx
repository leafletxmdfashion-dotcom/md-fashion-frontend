"use client";

import { Loader2, Lock } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { FormDialog, FormSection } from "@/components/form/form-dialog";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { todayISO } from "@/features/fabric/lib/format";
import { useKarigarOptions } from "@/features/production/hooks/use-production";
import { moneyText } from "@/features/production/lib/format";
import { ApiError } from "@/lib/api-client";

import { useEditIssue, useTeams } from "../hooks/use-stitching";
import { issueNumber, lineLabel } from "../lib/format";
import type { IssueDetail } from "../types/stitching.types";
import { AssigneePicker, type Assignee } from "./assignee-picker";

const RATE = /^\d{1,5}(\.\d{1,2})?$/;
const STITCHING_FIRST = ["KARIGAR", "STITCHING_SUPERVISOR"];

/** The issue's people as the picker names them. */
function assigneeOf(issue: IssueDetail): Assignee {
  if (issue.team.id) return `team:${issue.team.id}`;

  if (issue.karigarId) return `karigar:${issue.karigarId}`;

  return `group:${issue.members
    .map((member) => member.karigarId)
    .sort()
    .join(",")}`;
}

/**
 * Correct everything about an issue in one place: the work, its date, who does it, the rate, the
 * pieces on each line and the notes. Pieces that have come back stay; once any have, the people are
 * fixed (their pay is posted). A new rate re-prices what was already paid, and says why.
 */
export function EditIssueDialog({ issue, onOpenChange }: { issue: IssueDetail; onOpenChange: (open: boolean) => void }) {
  const { data: user } = useCurrentUser();
  const edit = useEditIssue();
  const teams = useTeams({ activeOnly: true, kind: "JOGADI" });
  const karigars = useKarigarOptions(undefined, "STITCHING");
  const initialAssignee = assigneeOf(issue);
  const [operation, setOperation] = useState(issue.operation);
  const [issueDate, setIssueDate] = useState(issue.date);
  const [assignee, setAssignee] = useState<Assignee>(initialAssignee);
  const [rate, setRate] = useState(issue.rate ?? "");
  const [rateReason, setRateReason] = useState("");
  const [notes, setNotes] = useState(issue.notes ?? "");
  const [quantities, setQuantities] = useState<Record<string, string>>(
    Object.fromEntries(issue.lines.map((line) => [line.id, String(line.quantity)])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  // A rate moves pay: only people who manage rates and see prices get the field.
  const canRate = hasPermission(user, "rates.manage") && hasPermission(user, "costing.view");
  const received = issue.lines.reduce((sum, line) => sum + line.received, 0);
  const paidPieces = issue.receipts
    .filter((receipt) => receipt.status === "POSTED")
    .reduce((sum, receipt) => sum + receipt.good, 0);
  const people = [...(karigars.data ?? [])].sort(
    (a, b) =>
      Number(STITCHING_FIRST.includes(b.category)) - Number(STITCHING_FIRST.includes(a.category)) ||
      a.name.localeCompare(b.name),
  );
  const typedRate = RATE.test(rate.trim()) ? Number(rate) : null;
  const rateChanged = canRate && rate.trim() !== "" && (issue.rate === null || typedRate !== Number(issue.rate));
  // Pay already posted at the old rate is adjusted: that needs a reason.
  const repricing = rateChanged && issue.rate !== null && paidPieces > 0;
  const difference =
    repricing && typedRate !== null ? Math.round((typedRate - Number(issue.rate)) * paidPieces * 100) / 100 : null;
  const total = issue.lines.reduce((sum, line) => sum + (Number(quantities[line.id]) || 0), 0);

  const submit = async () => {
    setFormError(null);

    const next: Record<string, string> = {};

    if (!operation.trim()) next.operation = "Enter the work, e.g. Full stitching.";

    if (!assignee) next.assignee = "Choose a Jogadi team or a karigar.";

    if (canRate && rate.trim() && typedRate === null) next.rate = "Enter the rate per piece, e.g. 12.50.";

    if (canRate && !rate.trim() && issue.rate !== null) next.rate = "A rate that was set cannot be cleared.";

    if (repricing && rateReason.trim().length < 3) next.rateReason = "Say why the rate changed (at least 3 characters).";

    for (const line of issue.lines) {
      const quantity = Number(quantities[line.id]);

      if (!Number.isInteger(quantity) || quantity < 1) next[line.id] = "Whole pieces, at least 1.";
      else if (quantity < line.received) next[line.id] = `${line.received} have already come back.`;
    }

    setErrors(next);

    if (Object.keys(next).length > 0) return;

    try {
      await edit.mutateAsync({
        id: issue.id,
        operation: operation.trim(),
        notes: notes.trim() || null,
        issueDate,
        // Left out when untouched, so an unchanged team's roster is not re-read.
        ...(assignee !== initialAssignee
          ? {
              assignee: assignee.startsWith("team:")
                ? { teamId: assignee.slice("team:".length) }
                : assignee.startsWith("group:")
                  ? { karigarIds: assignee.slice("group:".length).split(",") }
                  : { karigarId: assignee.slice("karigar:".length) },
            }
          : {}),
        ...(rateChanged && typedRate !== null ? { rate: typedRate, rateReason: rateReason.trim() || null } : {}),
        lines: issue.lines.map((line) => ({ id: line.id, quantity: Number(quantities[line.id]) })),
      });
      toast.success(`${name} updated.`);
      onOpenChange(false);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;

      // Line errors come back by position in the list sent, which is the issue's own order.
      setErrors(
        Object.fromEntries(
          Object.entries(apiError?.details ?? {}).map(([path, messages]) => {
            const line = /^lines\.(\d+)\./.exec(path);

            return [line ? (issue.lines[Number(line[1])]?.id ?? path) : path, messages[0] ?? ""];
          }),
        ),
      );
      setFormError(apiError?.message ?? "Could not save the changes.");
    }
  };

  // Made from wastage: people know it by its WU-number, and its pieces were made, not issued from a cutting.
  const name = issue.wastage?.code ?? issueNumber(issue.number);

  return (
    <FormDialog
      title={`Edit ${name}`}
      description={
        <>
          {issue.lot.lotNumber} · {issue.lot.articleName}
          {issue.wastage ? ", made from wastage" : ""}. Change anything that was entered wrong; pieces that have come
          back stay as they are.
        </>
      }
      onOpenChange={(open) => !edit.isPending && onOpenChange(open)}
      onSubmit={() => void submit()}
      summary={
        <>
          <strong className="text-foreground tabular-nums">{total}</strong> pcs {issue.wastage ? "made" : "issued"}
        </>
      }
      actions={
        <>
          <Button type="button" variant="outline" disabled={edit.isPending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={edit.isPending}>
            {edit.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Save changes
          </Button>
        </>
      }
    >
          {formError ? (
            <div>
              <FormAlert>{formError}</FormAlert>
            </div>
          ) : null}

          <FormSection step={1} title="Work and date">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="edit-issue-operation" label="Work" error={errors.operation}>
                <Input
                  {...fieldProps("edit-issue-operation", errors.operation)}
                  maxLength={60}
                  value={operation}
                  onChange={(event) => setOperation(event.target.value)}
                />
              </Field>
              <Field id="edit-issue-date" label="Issued on" error={errors.issueDate}>
                <DateField id="edit-issue-date" max={todayISO()} value={issueDate} onChange={setIssueDate} />
              </Field>
            </div>
          </FormSection>

          <FormSection step={2} title="Who does the work">
            {received > 0 ? (
              <p className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-[13px]">
                <Lock aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <span>
                  <span className="font-medium">{issue.team.name}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · fixed, because {received} {received === 1 ? "piece has" : "pieces have"} come back and the pay is
                    posted. To change it, delete the receipts first.
                  </span>
                </span>
              </p>
            ) : (
              <Field id="edit-issue-assignee" label="Jogadi team, a karigar, or several workers" error={errors.assignee}>
                <AssigneePicker
                  id="edit-issue-assignee"
                  value={assignee}
                  onChange={setAssignee}
                  teams={teams.data ?? []}
                  people={people}
                  multiple
                  invalid={Boolean(errors.assignee)}
                  loading={teams.isLoading || karigars.isLoading}
                  teamsHref="/teams?kind=JOGADI"
                  aria-label="Jogadi team or workers"
                />
              </Field>
            )}
          </FormSection>

          {canRate ? (
            <FormSection
              step={3}
              title="Rate"
              hint={issue.rate === null ? "Not set yet: nothing is paid until it is." : undefined}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  id="edit-issue-rate"
                  label="Rate per piece"
                  error={errors.rate}
                  description={
                    issue.rate === null
                      ? paidPieces > 0
                        ? `The ${paidPieces} Good pieces already received are paid at this rate on saving.`
                        : "Leave blank to keep it pending."
                      : `Now ${moneyText(issue.rate)}.`
                  }
                >
                  <InputGroup>
                    <InputGroupAddon>
                      <InputGroupText>Rs</InputGroupText>
                    </InputGroupAddon>
                    <InputGroupInput
                      {...fieldProps("edit-issue-rate", errors.rate)}
                      inputMode="decimal"
                      placeholder="e.g. 12.50"
                      className="text-right tabular-nums"
                      value={rate}
                      onChange={(event) => setRate(event.target.value)}
                    />
                  </InputGroup>
                </Field>
                {repricing ? (
                  <Field id="edit-issue-rate-reason" label="Why is the rate changing?" error={errors.rateReason}>
                    <Textarea
                      {...fieldProps("edit-issue-rate-reason", errors.rateReason)}
                      rows={2}
                      maxLength={300}
                      placeholder="e.g. Rate agreed with the Jogadi"
                      value={rateReason}
                      onChange={(event) => setRateReason(event.target.value)}
                    />
                  </Field>
                ) : null}
              </div>
              {difference !== null && difference !== 0 ? (
                <p className="text-[13px] text-muted-foreground" aria-live="polite">
                  {paidPieces} pieces already paid:{" "}
                  <span className={difference > 0 ? "font-medium text-success" : "font-medium text-destructive"}>
                    {difference > 0 ? "+" : "−"}
                    {moneyText(Math.abs(difference))}
                  </span>{" "}
                  {difference > 0 ? "more pay" : "taken back"}, split the same way as the pay.
                </p>
              ) : null}
            </FormSection>
          ) : null}

          <FormSection
            step={canRate ? 4 : 3}
            title="Pieces"
            hint={
              issue.wastage
                ? "How many pieces of each size were made. To change the item or add a size, remove the entry and make it again."
                : "Extra pieces come from what is waiting for stitching; pieces taken off go back to the cutting."
            }
          >
            <div className="overflow-hidden rounded-lg border">
              <table className="w-full text-[13px]">
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Size</th>
                    <th className="px-3 py-2 text-right font-medium">Received</th>
                    <th className="w-32 px-3 py-2 text-right font-medium">{issue.wastage ? "Made" : "Issued"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y border-t">
                  {issue.lines.map((line) => {
                    const label = lineLabel(line.colour, line.sizeLabel);
                    const error = errors[line.id];

                    return (
                      <tr key={line.id} className="align-top">
                        <td className="px-3 py-2 font-medium">
                          {label}
                          {error ? <p className="mt-1 font-normal text-destructive">{error}</p> : null}
                        </td>
                        <td className="px-3 py-2 text-right text-muted-foreground tabular-nums">{line.received}</td>
                        <td className="px-3 py-1.5">
                          <Input
                            aria-label={`Issued, ${label}`}
                            aria-invalid={error ? true : undefined}
                            inputMode="numeric"
                            className="h-8 text-right tabular-nums"
                            value={quantities[line.id] ?? ""}
                            onChange={(event) =>
                              setQuantities((current) => ({ ...current, [line.id]: event.target.value }))
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </FormSection>

          <Field id="edit-issue-notes" label="Notes" description="Optional">
            <Textarea
              id="edit-issue-notes"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>

    </FormDialog>
  );
}
