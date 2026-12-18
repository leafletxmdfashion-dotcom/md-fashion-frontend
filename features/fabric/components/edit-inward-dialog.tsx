"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { BlockedDialog } from "@/components/corrections/blocked-dialog";
import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { FormDialog, FormSection } from "@/components/form/form-dialog";
import { SuggestInput } from "@/components/form/suggest-input";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api-client";
import { applyServerError } from "@/lib/form-errors";

import { useEditInward, useFabricOptions, useSuppliers } from "../hooks/use-fabric";
import { amountOf, formatMoney, hasPlaces, inwardNumber, todayISO, UNIT_LABEL } from "../lib/format";
import type { Inward } from "../types/fabric.types";

const schema = z
  .object({
    fabricName: z.string().trim().min(1, "Enter the fabric name.").max(100, "Keep the name under 100 characters."),
    inwardDate: z
      .string()
      .min(1, "Enter the date.")
      .refine((value) => value <= todayISO(), "Date cannot be in the future."),
    quantity: z
      .number({ invalid_type_error: "Enter a quantity." })
      .positive("Quantity must be more than zero.")
      .refine((value) => hasPlaces(value, 3), "Use at most 3 decimals for quantity."),
    billPending: z.boolean(),
    rate: z.preprocess(
      (value) => (Number.isNaN(value) ? undefined : value),
      z
        .number()
        .min(0, "Rate cannot be negative.")
        .refine((value) => hasPlaces(value, 2), "Use at most 2 decimals for rate.")
        .optional(),
    ),
    supplier: z.string().trim().max(100),
    invoiceRef: z.string().trim().max(50),
    notes: z.string().trim().max(500),
  })
  .superRefine((values, ctx) => {
    if (!values.billPending && values.rate === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rate"],
        message: "Enter the rate, or turn on Bill not received yet.",
      });
    }
  });

type Values = z.input<typeof schema>;

/**
 * Fix a purchase. Supplier, invoice and notes change in place; a new fabric, date, quantity or rate
 * saves a corrected version under the same number (the page then shows that version).
 * `showPrice` = See prices & costs: without it the rate is neither shown nor sent.
 */
export function EditInwardDialog({
  inward,
  showPrice,
  onOpenChange,
  onSaved,
}: {
  inward: Inward;
  showPrice: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (inward: Inward) => void;
}) {
  const fabrics = useFabricOptions();
  const suppliers = useSuppliers();
  const save = useEditInward();
  const [blocked, setBlocked] = useState<ApiError | null>(null);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      fabricName: inward.fabric.name,
      inwardDate: inward.inwardDate,
      quantity: inward.quantity,
      // Without prices the rate is hidden (null): treat it as set so the form still validates.
      billPending: showPrice && inward.billStatus === "PENDING",
      rate: inward.rate ?? (showPrice ? undefined : 0),
      supplier: inward.supplier ?? "",
      invoiceRef: inward.invoiceRef ?? "",
      notes: inward.notes ?? "",
    },
  });
  const { errors, isSubmitting } = form.formState;
  const [quantity, rate, billPending] = useWatch({
    control: form.control,
    name: ["quantity", "rate", "billPending"],
  });
  const unit = UNIT_LABEL[inward.fabric.unit];
  const amount = amountOf(
    Number.isFinite(quantity) ? quantity : 0,
    typeof rate === "number" && Number.isFinite(rate) ? rate : 0,
  );
  // Fabrics in another unit cannot take this purchase, so they are not suggested.
  const sameUnit = fabrics.data?.filter((fabric) => fabric.unit === inward.fabric.unit).map((fabric) => fabric.name);

  const onSubmit = form.handleSubmit(async (raw) => {
    const values = schema.parse(raw);

    try {
      const saved = await save.mutateAsync({
        id: inward.id,
        fabricName: values.fabricName,
        inwardDate: values.inwardDate,
        quantity: values.quantity,
        ...(showPrice ? { rate: values.billPending ? null : (values.rate ?? null) } : {}),
        supplier: values.supplier || null,
        invoiceRef: values.invoiceRef || null,
        notes: values.notes || null,
      });

      toast.success(`${inwardNumber(saved.number)} updated.`);
      onSaved?.(saved);
      onOpenChange(false);
    } catch (error) {
      if (error instanceof ApiError && error.code === "BLOCKED") setBlocked(error);
      else applyServerError(error, form);
    }
  });

  const priced = showPrice && !billPending;

  return (
    <>
      <FormDialog
        title={`Edit purchase ${inwardNumber(inward.number)}`}
        description="Changing the fabric, date, quantity or rate saves a corrected version under the same number; stock and costs move by the difference."
        onOpenChange={(open) => !isSubmitting && onOpenChange(open)}
        onSubmit={() => void onSubmit()}
        summary={form.formState.isDirty ? "Unsaved changes" : "No changes yet"}
        actions={
          <>
            <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Save changes
            </Button>
          </>
        }
      >
        {errors.root?.server ? (
          <div>
            <FormAlert>{errors.root.server.message}</FormAlert>
          </div>
        ) : null}

        <FormSection step={1} title="Fabric">

            <Field
              id="edit-inward-fabric"
              label="Fabric name"
              error={errors.fabricName?.message}
              description="Wrong fabric? Pick the right one, or correct the spelling."
            >
              <Controller
                control={form.control}
                name="fabricName"
                render={({ field }) => (
                  <SuggestInput
                    {...fieldProps("edit-inward-fabric", errors.fabricName?.message)}
                    suggestions={sameUnit ?? []}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    name={field.name}
                  />
                )}
              />
            </Field>
        </FormSection>

        <FormSection step={2} title={showPrice ? "Quantity and price" : "Quantity"}>
            <div className={priced ? "grid grid-cols-2 gap-4 sm:grid-cols-4" : "grid grid-cols-2 gap-4"}>
              <Field id="edit-inward-date" label="Date" error={errors.inwardDate?.message}>
                <Controller
                  control={form.control}
                  name="inwardDate"
                  render={({ field }) => (
                    <DateField
                      {...fieldProps("edit-inward-date", errors.inwardDate?.message)}
                      max={todayISO()}
                      name={field.name}
                      ref={field.ref}
                      value={field.value ?? ""}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                    />
                  )}
                />
              </Field>
              <Field id="edit-inward-quantity" label="Quantity" error={errors.quantity?.message}>
                <InputGroup>
                  <InputGroupInput
                    {...fieldProps("edit-inward-quantity", errors.quantity?.message)}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    {...form.register("quantity", { valueAsNumber: true })}
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupText>{unit}</InputGroupText>
                  </InputGroupAddon>
                </InputGroup>
              </Field>
              {priced ? (
                <>
                  <Field id="edit-inward-rate" label="Rate" error={errors.rate?.message}>
                    <InputGroup>
                      <InputGroupAddon>
                        <InputGroupText>Rs</InputGroupText>
                      </InputGroupAddon>
                      <InputGroupInput
                        {...fieldProps("edit-inward-rate", errors.rate?.message)}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        {...form.register("rate", { valueAsNumber: true })}
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupText>/{unit}</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                  </Field>
                  <div className="grid content-start gap-1.5">
                    <span className="text-[13px] font-medium text-foreground/90">Amount</span>
                    <output
                      htmlFor="edit-inward-quantity edit-inward-rate"
                      className="flex h-9 items-center justify-end rounded-md bg-muted px-3 text-sm font-semibold tabular-nums"
                    >
                      {formatMoney(amount)}
                    </output>
                  </div>
                </>
              ) : null}
            </div>

            {showPrice ? (
              <div className="flex items-start gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
                <Controller
                  control={form.control}
                  name="billPending"
                  render={({ field }) => (
                    <Switch
                      id="edit-inward-bill-pending"
                      checked={field.value}
                      onCheckedChange={(checked) => field.onChange(checked)}
                      className="mt-0.5"
                    />
                  )}
                />
                <label htmlFor="edit-inward-bill-pending" className="grid gap-0.5 text-[13px]">
                  <span className="font-medium">Bill not received yet</span>
                  <span className="text-muted-foreground">
                    No rate until the bill comes; cutting is re-costed then.
                  </span>
                </label>
              </div>
            ) : null}
        </FormSection>

        <FormSection step={3} title="Supplier and bill" optional>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="edit-inward-supplier" label="Supplier" error={errors.supplier?.message} description="Optional">
                <Controller
                  control={form.control}
                  name="supplier"
                  render={({ field }) => (
                    <SuggestInput
                      {...fieldProps("edit-inward-supplier", errors.supplier?.message)}
                      suggestions={suppliers.data ?? []}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      name={field.name}
                    />
                  )}
                />
              </Field>
              <Field
                id="edit-inward-invoice"
                label="Invoice / bill no."
                error={errors.invoiceRef?.message}
                description="Optional"
              >
                <Input
                  {...fieldProps("edit-inward-invoice", errors.invoiceRef?.message)}
                  autoComplete="off"
                  {...form.register("invoiceRef")}
                />
              </Field>
            </div>
        </FormSection>

            <Field id="edit-inward-notes" label="Notes" error={errors.notes?.message}>
              <Textarea
                {...fieldProps("edit-inward-notes", errors.notes?.message)}
                rows={2}
                {...form.register("notes")}
              />
            </Field>
      </FormDialog>
      <BlockedDialog error={blocked} onClose={() => setBlocked(null)} />
    </>
  );
}
