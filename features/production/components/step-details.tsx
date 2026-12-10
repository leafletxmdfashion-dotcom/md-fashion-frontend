"use client";

import Link from "next/link";
import { useState } from "react";
import { Controller, type UseFormReturn } from "react-hook-form";

import { Field, fieldProps } from "@/components/form/field";
import { SuggestInput } from "@/components/form/suggest-input";
import { DateField } from "@/components/ui/date-field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { FabricCombobox } from "@/features/fabric/components/fabric-combobox";
import { InwardFormDialog } from "@/features/fabric/components/inward-form-dialog";
import { useNextLotNumber } from "@/features/settings/settings.api";
import { todayISO } from "@/features/fabric/lib/format";
import type { FabricOption } from "@/features/fabric/types/fabric.types";

import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";

import { useKarigarOptions } from "../hooks/use-production";
import type { BatchResult } from "../lib/cutting-calc";
import { CATEGORY_LABEL, karigarCode, microKgText, PAY_MODE_LABEL, type QtyUnit } from "../lib/format";
import type { CuttingFormValues } from "../lib/form-model";
import type { Article, LotListItem } from "../types/production.types";
import { ItemPicker } from "./item-tools";

export interface StepProps {
  form: UseFormReturn<CuttingFormValues>;
  calc: BatchResult;
  errorAt: (path: string) => string | undefined;
  /** The chosen fabric's unit: Pala, Thaan and wastage are in kg, or metres for fabric bought by the metre. */
  unit: QtyUnit;
}

function MasterSelect({
  value,
  onChange,
  invalid,
}: {
  value: string;
  onChange: (id: string) => void;
  invalid: boolean;
}) {
  // Any active karigar can cut; cutting masters are listed first.
  const masters = useKarigarOptions();

  const sorted = [...(masters.data ?? [])].sort(
    (a, b) =>
      Number(b.category === "CUTTING_MASTER") - Number(a.category === "CUTTING_MASTER") || a.name.localeCompare(b.name),
  );

  const items = sorted.map((master) => ({
    value: master.id,
    label: master.name,
  }));

  return (
    <>
      <Select items={items} value={value || null} onValueChange={(next) => onChange(next ?? "")}>
        <SelectTrigger id="cutting-master" className="w-full" aria-invalid={invalid || undefined}>
          <SelectValue placeholder={masters.isLoading ? "Loading…" : "Choose who cuts"} />
        </SelectTrigger>
        <SelectContent>
          {sorted.map((master) => (
            <SelectItem
              key={master.id}
              value={master.id}
              description={
                <>
                  {karigarCode(master.number)} · {CATEGORY_LABEL[master.category]} · {PAY_MODE_LABEL[master.payMode]}
                </>
              }
            >
              {master.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {masters.data?.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No karigars yet.{" "}
          <Link href="/karigar" className="text-link hover:underline">
            Add one in Staff &amp; Karigar
          </Link>
          .
        </p>
      ) : null}
    </>
  );
}

/** Section 1: lot number, item, fabric, and who cuts when. */
export function StepDetails({
  form,
  errorAt,
  locked,
  openLots,
  matchedLot,
  matchedArticle,
  fabrics,
  storeKg,
  unit,
}: StepProps & {
  /** True once the cutting is saved: its lot, item and fabric are fixed. */
  locked: boolean;
  openLots: LotListItem[];
  matchedLot: LotListItem | undefined;
  matchedArticle: Article | undefined;
  fabrics: FabricOption[];
  storeKg: bigint | null;
}) {
  const { data: user } = useCurrentUser();
  const canManageItems = hasPermission(user, "production.manage");
  const canReceiveFabric = hasPermission(user, "fabric.inward");
  const [receiving, setReceiving] = useState<{ name: string; key: number } | null>(null);
  const lotNumber = form.watch("lotNumber");
  // The next number from the Settings pattern, offered while the field is empty.
  const suggestedLot = useNextLotNumber(undefined, !locked);
  const articleName = form.watch("articleName");
  const fixed = locked || matchedLot !== undefined;

  const lotHint = locked
    ? "Fixed once the cutting is saved"
    : matchedLot
      ? `Existing lot · ${matchedLot.article.name} · ${matchedLot.cutPieces.toLocaleString("en-IN")} pieces cut so far. This cutting is added to it.`
      : lotNumber.trim()
        ? "New lot · created when you save"
        : "Type the lot number, or pick an open lot to add more cutting to it";

  // A saved cutting's item already exists, even when its lot is not in the open-lot list.
  const itemHint =
    locked || matchedLot
      ? "From the lot"
      : matchedArticle
        ? `Existing item · ${matchedArticle.code}${matchedArticle.defaultMarker ? " · saved measurements filled in" : ""}`
        : articleName.trim()
          ? "New item · created when you save"
          : undefined;

  return (
    <div className="rounded-lg border bg-card p-4 sm:p-5">
      <div className="grid gap-4 md:grid-cols-3">
        <Field
          id="lot-number"
          label="Lot number"
          error={errorAt("lotNumber")}
          description={lotHint}
          action={
            !locked && !lotNumber.trim() && suggestedLot.data ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() =>
                  form.setValue("lotNumber", suggestedLot.data!, { shouldDirty: true, shouldValidate: true })
                }
              >
                Use {suggestedLot.data}
              </Button>
            ) : null
          }
        >
          <Controller
            control={form.control}
            name="lotNumber"
            render={({ field }) => (
              <SuggestInput
                {...fieldProps("lot-number", errorAt("lotNumber"))}
                suggestions={openLots.map((lot) => lot.lotNumber)}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                name={field.name}
                placeholder={suggestedLot.data ? `e.g. ${suggestedLot.data}` : "e.g. LOT-45"}
                readOnly={locked}
                className={locked ? "bg-muted" : undefined}
                autoFocus={!locked}
              />
            )}
          />
        </Field>
        <Field
          id="article-name"
          label="Item / design"
          error={errorAt("articleName") ?? errorAt("article.name") ?? errorAt("article")}
          description={itemHint}
        >
          <Controller
            control={form.control}
            name="articleName"
            render={({ field }) => (
              <ItemPicker
                id="article-name"
                value={field.value}
                onChange={field.onChange}
                invalid={Boolean(errorAt("articleName"))}
                disabled={fixed}
                canManage={canManageItems}
              />
            )}
          />
        </Field>
        <Field
          id="lot-fabric"
          label="Fabric"
          error={errorAt("fabricId")}
          description={
            storeKg === null
              ? "Cut by kg, or by metre for fabric bought by the metre"
              : `${microKgText(storeKg, unit)} in store${unit === "METER" ? " · cut by the metre" : ""}`
          }
        >
          <Controller
            control={form.control}
            name="fabricId"
            render={({ field }) =>
              fixed ? (
                <Input
                  id="lot-fabric"
                  readOnly
                  className="bg-muted"
                  value={fabrics.find((fabric) => fabric.id === field.value)?.name ?? matchedLot?.fabric.name ?? ""}
                />
              ) : (
                <FabricCombobox
                  id="lot-fabric"
                  fabrics={fabrics}
                  value={field.value}
                  onChange={field.onChange}
                  // Fabric not bought before (e.g. arrived before its bill): receive it right here.
                  onCreate={canReceiveFabric ? (name) => setReceiving({ name, key: Date.now() }) : undefined}
                  invalid={Boolean(errorAt("fabricId"))}
                  placeholder="Search fabric"
                />
              )
            }
          />
        </Field>

        <Field id="cutting-date" label="Cutting date" error={errorAt("cuttingDate")}>
          <Controller
            control={form.control}
            name="cuttingDate"
            render={({ field }) => (
              <DateField
                {...fieldProps("cutting-date", errorAt("cuttingDate"))}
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
        <Field
          id="cutting-master"
          label="Cutting master"
          error={errorAt("cuttingMasterId")}
          description="Needed before fabric is issued"
        >
          <Controller
            control={form.control}
            name="cuttingMasterId"
            render={({ field }) => (
              <MasterSelect
                value={field.value}
                onChange={field.onChange}
                invalid={Boolean(errorAt("cuttingMasterId"))}
              />
            )}
          />
        </Field>
        <Field id="cutting-notes" label="Notes" error={errorAt("notes")} description="Optional">
          <Input
            {...fieldProps("cutting-notes", errorAt("notes"))}
            autoComplete="off"
            placeholder="e.g. Rush order, cut by Friday"
            {...form.register("notes")}
          />
        </Field>
      </div>
      {receiving ? (
        <InwardFormDialog
          key={receiving.key}
          open
          onOpenChange={(open) => (open ? undefined : setReceiving(null))}
          defaultFabricName={receiving.name}
          defaultBillPending
          onSaved={(inward) => form.setValue("fabricId", inward.fabric.id, { shouldDirty: true, shouldValidate: true })}
        />
      ) : null}
    </div>
  );
}
