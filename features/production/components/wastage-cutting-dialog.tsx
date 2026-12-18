"use client";

import { Loader2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { FormDialog, FormSection } from "@/components/form/form-dialog";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { todayISO } from "@/features/fabric/lib/format";
import { useCutFromWastage, WastageSourcePicker, type PickedSource } from "@/features/wastage/wastage-sources";
import { ApiError } from "@/lib/api-client";

import { useKarigarOptions } from "../hooks/use-production";

interface Row {
  key: number;
  size: string;
  colour: string;
  quantity: string;
}

/**
 * Cut counted pieces from wastage: a new lot whose pieces wait for stitching like any other.
 * No fabric leaves the store; the offcut's weight stays an estimate and is not drawn down.
 */
export function WastageCuttingDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const cut = useCutFromWastage();
  const masters = useKarigarOptions(undefined, "CUTTING");
  const [source, setSource] = useState<PickedSource | null>(null);
  const [item, setItem] = useState("");
  const [lotNumber, setLotNumber] = useState("");
  const [date, setDate] = useState(todayISO());
  const [masterId, setMasterId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<Row[]>([{ key: 0, size: "", colour: "", quantity: "" }]);
  // One submission, one key: a retry after a lost reply cannot cut the pieces twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const setRow = (key: number, patch: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const filled = rows.filter((row) => row.size.trim() || row.quantity.trim());
  const total = filled.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
  const masterItems = (masters.data ?? []).map((person) => ({ value: person.id, label: person.name }));

  const submit = async () => {
    setFormError(null);

    const next: Record<string, string> = {};

    if (!source) next.source = "Choose where the wastage is from.";

    if (!item.trim()) next.item = "Enter the item, e.g. Tie.";

    if (!lotNumber.trim()) next.lotNumber = "Enter the lot number.";

    if (!masterId) next.master = "Choose the cutting master.";

    if (filled.length === 0) next.rows = "Add at least one size with its pieces.";

    for (const row of filled) {
      const quantity = Number(row.quantity);

      if (!row.size.trim()) next[`row.${row.key}`] = "Enter the size.";
      else if (!Number.isInteger(quantity) || quantity < 1) next[`row.${row.key}`] = "Whole pieces, at least 1.";
    }

    setErrors(next);

    if (Object.keys(next).length > 0) return;

    try {
      const batch = await cut.mutateAsync({
        idempotencyKey,
        source: source!.ref,
        article: { name: item.trim(), code: null },
        lotNumber: lotNumber.trim(),
        cuttingDate: date,
        cuttingMasterId: masterId!,
        notes: notes.trim() || null,
        outputs: filled.map((row) => ({
          sizeLabel: row.size.trim(),
          ...(row.colour.trim() ? { colour: row.colour.trim() } : {}),
          quantity: Number(row.quantity),
        })),
      });

      toast.success(`${lotNumber.trim()}: ${total} pieces cut from wastage, waiting for stitching.`);
      onOpenChange(false);
      router.push(`/cutting/${batch.id}`);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      const details = apiError?.details ?? {};

      // Row errors come back by position in the list sent.
      setErrors(
        Object.fromEntries(
          Object.entries(details).map(([path, messages]) => {
            const row = /^outputs\.(\d+)\./.exec(path);
            const key =
              path === "cuttingMasterId"
                ? "master"
                : path === "article"
                  ? "item"
                  : row
                    ? `row.${filled[Number(row[1])]?.key}`
                    : path;

            return [key, messages[0] ?? ""];
          }),
        ),
      );
      setFormError(apiError?.message ?? "Could not save the cutting.");
    }
  };

  return (
    <FormDialog
      title="Cut from wastage"
      description="Count the pieces cut from leftover fabric. They become a lot of their own and wait for stitching. No fabric leaves the store."
      onOpenChange={(open) => !cut.isPending && onOpenChange(open)}
      onSubmit={() => void submit()}
      summary={
        total > 0 ? (
          <>
            <strong className="text-foreground tabular-nums">{total.toLocaleString("en-IN")}</strong> pieces cut
          </>
        ) : (
          "Nothing entered yet"
        )
      }
      actions={
        <>
          <Button type="button" variant="outline" disabled={cut.isPending} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={cut.isPending}>
                {cut.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                Save cutting
              </Button>
        </>
      }
    >
          {formError ? (
            <div>
              <FormAlert>{formError}</FormAlert>
            </div>
          ) : null}

          <FormSection step={1} title="Wastage used" hint="The leftover fabric these pieces were cut from.">

          <Field id="wastage-cut-source" label="Wastage from" error={errors.source}>
            <WastageSourcePicker
              id="wastage-cut-source"
              value={source}
              onChange={setSource}
              invalid={Boolean(errors.source)}
            />
          </Field>
          </FormSection>

          <FormSection step={2} title="Lot and cutter" hint="The pieces become a lot of their own under this number.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="wastage-cut-item" label="Item" error={errors.item}>
              <Input
                {...fieldProps("wastage-cut-item", errors.item)}
                maxLength={100}
                placeholder="e.g. Tie"
                value={item}
                onChange={(event) => setItem(event.target.value)}
              />
            </Field>
            <Field id="wastage-cut-lot" label="Lot number" error={errors.lotNumber}>
              <Input
                {...fieldProps("wastage-cut-lot", errors.lotNumber)}
                maxLength={30}
                value={lotNumber}
                onChange={(event) => setLotNumber(event.target.value)}
              />
            </Field>
            <Field id="wastage-cut-date" label="Cutting date">
              <DateField id="wastage-cut-date" max={todayISO()} value={date} onChange={setDate} />
            </Field>
            <Field id="wastage-cut-master" label="Cutting master" error={errors.master}>
              <Select items={masterItems} value={masterId} onValueChange={setMasterId}>
                <SelectTrigger id="wastage-cut-master" className="w-full" aria-invalid={errors.master ? true : undefined}>
                  <SelectValue placeholder={masters.isLoading ? "Loading…" : "Choose"} />
                </SelectTrigger>
                <SelectContent>
                  {masterItems.map((person) => (
                    <SelectItem key={person.value} value={person.value}>
                      {person.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          </FormSection>

          <FormSection step={3} title="Pieces cut" hint="One row for each size, and colour if you keep them apart.">
          <div className="grid gap-2">
            {rows.map((row, index) => {
              const error = errors[`row.${row.key}`];

              return (
                <div key={row.key} className="grid gap-1">
                  <div className="grid grid-cols-[1fr_1fr_6rem_auto] items-center gap-2">
                    <Input
                      aria-label={`Size, row ${index + 1}`}
                      aria-invalid={error ? true : undefined}
                      placeholder="Size"
                      maxLength={20}
                      className="h-8"
                      value={row.size}
                      onChange={(event) => setRow(row.key, { size: event.target.value })}
                    />
                    <Input
                      aria-label={`Colour, row ${index + 1}`}
                      placeholder="Colour (optional)"
                      maxLength={50}
                      className="h-8"
                      value={row.colour}
                      onChange={(event) => setRow(row.key, { colour: event.target.value })}
                    />
                    <Input
                      aria-label={`Pieces, row ${index + 1}`}
                      aria-invalid={error ? true : undefined}
                      inputMode="numeric"
                      placeholder="Pieces"
                      className="h-8 text-right tabular-nums"
                      value={row.quantity}
                      onChange={(event) => setRow(row.key, { quantity: event.target.value })}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove row ${index + 1}`}
                      disabled={rows.length === 1}
                      onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                  {error ? <p className="text-xs text-destructive">{error}</p> : null}
                </div>
              );
            })}
            {errors.rows ? <p className="text-xs text-destructive">{errors.rows}</p> : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              onClick={() =>
                setRows((current) => [
                  ...current,
                  { key: Math.max(...current.map((row) => row.key)) + 1, size: "", colour: "", quantity: "" },
                ])
              }
            >
              <Plus aria-hidden />
              Add size
            </Button>
          </div>
          </FormSection>

          <Field id="wastage-cut-notes" label="Notes" description="Optional">
            <Textarea
              id="wastage-cut-notes"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>

    </FormDialog>
  );
}
