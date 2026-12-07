"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";

import { factoryDay } from "@/lib/dates";
import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";
import { ApiError } from "@/lib/api-client";

import type { RateChange } from "../types/stitching.types";

const RATE = /^\d{1,5}(\.\d{1,2})?$/;

/**
 * Set a pending rate per piece, or change one. A change after pay was posted needs a reason:
 * the difference for pieces already paid is posted on top. Shared by stitching and packing.
 */
export function SetRateForm({
  current,
  paidPieces,
  onSave,
  onDone,
}: {
  /** The rate now; null = pending. */
  current: string | null;
  /** Pieces done so far (paid now when setting, adjusted when changing). */
  paidPieces: number;
  onSave: (input: { rate: number; reason: string | null }) => Promise<unknown>;
  onDone: () => void;
}) {
  const [rate, setRate] = useState(current ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const changing = current !== null && paidPieces > 0;
  const typed = RATE.test(rate.trim()) ? Number(rate) : null;
  const difference = changing && typed !== null ? Math.round((typed - Number(current)) * paidPieces * 100) / 100 : null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (typed === null) return setError("Enter the rate per piece, e.g. 12.50.");

    if (changing && reason.trim().length < 3) return setError("Say why the rate changed (at least 3 characters).");

    setError(null);
    setPending(true);

    try {
      await onSave({ rate: typed, reason: reason.trim() || null });
      onDone();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save the rate.");
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      noValidate
      className="grid gap-3 rounded-lg border border-primary/30 bg-muted/30 p-3"
    >
      <p className="text-[13px] font-medium">{current === null ? "Set the rate per piece" : "Change the rate"}</p>
      {error ? <FormAlert>{error}</FormAlert> : null}
      <Field
        id="set-rate"
        label="Rate per piece"
        description={
          current === null
            ? paidPieces > 0
              ? `The ${paidPieces} pieces done so far are paid at this rate now.`
              : "Pieces are paid at this rate as they come in."
            : `Now ${moneyText(current)}.`
        }
      >
        <InputGroup className="max-w-48">
          <InputGroupAddon>
            <InputGroupText>Rs</InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            {...fieldProps("set-rate", undefined)}
            inputMode="decimal"
            placeholder="e.g. 12.50"
            className="text-right tabular-nums"
            value={rate}
            onChange={(event) => setRate(event.target.value)}
            autoFocus
          />
        </InputGroup>
      </Field>
      {changing ? (
        <>
          <Field id="set-rate-reason" label="Why is it changing?">
            <Textarea
              id="set-rate-reason"
              rows={2}
              maxLength={300}
              placeholder="e.g. Rate agreed with the Jogadi"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          {difference !== null && difference !== 0 ? (
            <p className="text-[13px] text-muted-foreground">
              {paidPieces} pieces already paid:{" "}
              <span className={difference > 0 ? "font-medium text-success" : "font-medium text-destructive"}>
                {difference > 0 ? "+" : "−"}
                {moneyText(Math.abs(difference))}
              </span>{" "}
              {difference > 0 ? "more pay" : "taken back"}, split the same way as the pay.
            </p>
          ) : null}
        </>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Save rate
        </Button>
      </div>
    </form>
  );
}

/** Every rate set or change, oldest first. */
export function RateHistory({ changes }: { changes: RateChange[] }) {
  return (
    <ul className="grid gap-1.5">
      {changes.map((change) => (
        <li key={change.id} className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
          <span>
            {change.oldRate === null ? (
              <>Set to {moneyText(change.newRate)}</>
            ) : (
              <>
                {moneyText(change.oldRate)} → {moneyText(change.newRate)}
              </>
            )}
            <span className="text-muted-foreground">
              {" "}
              · {formatDate(factoryDay(change.at))} · {change.by}
              {change.reason ? ` · ${change.reason}` : ""}
            </span>
          </span>
          {change.pieces > 0 ? (
            <span className="text-muted-foreground tabular-nums">
              {change.pieces} pcs ·{" "}
              {Number(change.amount) < 0 ? `−${moneyText(change.amount.slice(1))}` : moneyText(change.amount)}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
