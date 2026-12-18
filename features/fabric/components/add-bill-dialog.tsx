"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { FormDialog, FormSection } from "@/components/form/form-dialog";
import { SuggestInput } from "@/components/form/suggest-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { ApiError } from "@/lib/api-client";

import { useAddBill, useSuppliers } from "../hooks/use-fabric";
import { formatDate, formatMoney, formatQty, inwardNumber, UNIT_LABEL } from "../lib/format";
import type { Inward } from "../types/fabric.types";

const RATE = /^\d{1,8}(\.\d{1,2})?$/;

/**
 * The bill of fabric that came before it: the rate (and supplier and invoice if not typed yet).
 * The purchase then counts towards the fabric's average rate, and cutting done meanwhile is
 * re-costed at the real rate once no bill of the fabric is pending. One-time.
 */
export function AddBillDialog({ inward, onOpenChange }: { inward: Inward; onOpenChange: (open: boolean) => void }) {
  const addBill = useAddBill();
  const suppliers = useSuppliers();
  const [rate, setRate] = useState("");
  const [supplier, setSupplier] = useState(inward.supplier ?? "");
  const [invoiceRef, setInvoiceRef] = useState(inward.invoiceRef ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const unit = UNIT_LABEL[inward.fabric.unit];
  const typed = RATE.test(rate.trim()) ? Number(rate) : null;
  const amount = typed === null ? null : Math.round(typed * inward.quantity * 100) / 100;

  const submit = async () => {
    setFormError(null);

    if (typed === null) return setErrors({ rate: "Enter the rate on the bill, e.g. 420." });

    setErrors({});

    try {
      const result = await addBill.mutateAsync({
        id: inward.id,
        rate: typed,
        supplier: supplier.trim() || null,
        invoiceRef: invoiceRef.trim() || null,
        notes: null,
      });

      toast.success(
        `${inwardNumber(inward.number)} billed at ${formatMoney(typed)}/${unit}.` +
          (result.recostedBatches > 0
            ? ` ${result.recostedBatches} cutting${result.recostedBatches === 1 ? "" : "s"} re-costed at the real rate.`
            : ""),
      );
      onOpenChange(false);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;

      setErrors(
        Object.fromEntries(Object.entries(apiError?.details ?? {}).map(([key, value]) => [key, value[0] ?? ""])),
      );
      setFormError(apiError?.message ?? "Could not add the bill.");
    }
  };

  return (
    <FormDialog
      size="md"
      title={`Add bill · ${inwardNumber(inward.number)}`}
      description={`${formatQty(inward.quantity, inward.fabric.unit)} of ${inward.fabric.name}, received ${formatDate(inward.inwardDate)}. Cutting done since then is re-costed at this rate.`}
      onOpenChange={onOpenChange}
      onSubmit={() => void submit()}
      initialFocus={() => document.getElementById("bill-rate")}
      summary={amount === null ? "Enter the rate on the bill" : `Bill amount ${formatMoney(amount)}`}
      actions={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={addBill.isPending}>
            {addBill.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Save bill
          </Button>
        </>
      }
    >
      {formError ? (
        <div>
          <FormAlert>{formError}</FormAlert>
        </div>
      ) : null}
      <FormSection step={1} title="Rate" hint={`For ${formatQty(inward.quantity, inward.fabric.unit)} received.`}>
          <div className="grid grid-cols-2 gap-4">
            <Field id="bill-rate" label="Rate on the bill" error={errors.rate}>
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>Rs</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  {...fieldProps("bill-rate", errors.rate)}
                  inputMode="decimal"
                  placeholder="e.g. 420"
                  className="text-right tabular-nums"
                  value={rate}
                  onChange={(event) => setRate(event.target.value)}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupText>/{unit}</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
            </Field>
            <div className="grid content-start gap-1.5">
              <span className="text-[13px] font-medium text-foreground/90">Amount</span>
              <output
                htmlFor="bill-rate"
                className="flex h-9 items-center justify-end rounded-md bg-muted px-3 text-sm font-semibold tabular-nums"
              >
                {amount === null ? "—" : formatMoney(amount)}
              </output>
            </div>
          </div>
      </FormSection>
      <FormSection step={2} title="Supplier and bill no." optional>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="bill-supplier" label="Supplier" description="Optional" error={errors.supplier}>
              <SuggestInput
                {...fieldProps("bill-supplier", errors.supplier)}
                suggestions={suppliers.data ?? []}
                value={supplier}
                onChange={setSupplier}
                maxLength={100}
              />
            </Field>
            <Field id="bill-invoice" label="Invoice / bill no." description="Optional" error={errors.invoiceRef}>
              <Input
                {...fieldProps("bill-invoice", errors.invoiceRef)}
                autoComplete="off"
                maxLength={50}
                value={invoiceRef}
                onChange={(event) => setInvoiceRef(event.target.value)}
              />
            </Field>
          </div>
      </FormSection>
    </FormDialog>
  );
}
