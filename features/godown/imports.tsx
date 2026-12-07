"use client";

import { Loader2, PackagePlus, Plus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { SuggestInput } from "@/components/form/suggest-input";
import { StatusChip } from "@/components/status-chip";
import { DateField } from "@/components/ui/date-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate, todayISO } from "@/features/fabric/lib/format";
import { ItemPicker } from "@/features/production/components/item-tools";
import { useArticleOptions } from "@/features/production/hooks/use-production";
import { nameKey } from "@/features/production/lib/form-model";
import { useSeason } from "@/features/seasons/season-context";
import { moneyText } from "@/features/production/lib/format";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import { useCreateImport, useImport, useImports, useReverseImport, useVendors, type VendorImport } from "./godown.api";
import { ItemRowHint, sizeSuggestions, useItemByName } from "./item-stock";

/** Sizes the factory uses, offered while typing; any size can be typed. */
const SIZE_SUGGESTIONS = [
  "S",
  "M",
  "L",
  "XL",
  "2XL",
  "3XL",
  "4XL",
  "5XL",
  "20",
  "22",
  "24",
  "26",
  "28",
  "30",
  "32",
  "34",
];

const RATE = /^\d{1,7}(\.\d{1,2})?$/;

interface SizeRow {
  key: number;
  size: string;
  quantity: string;
  focus?: "size" | "pieces";
}
interface ImportGroup {
  key: number;
  item: string;
  rate: string;
  sizes: SizeRow[];
}
let nextKey = 1;
const emptySize = (): SizeRow => ({ key: nextKey++, size: "", quantity: "" });
const emptyGroup = (item = ""): ImportGroup => ({
  key: nextKey++,
  item,
  rate: "",
  sizes: [emptySize(), emptySize()],
});
const filledSize = (row: SizeRow) => Boolean(row.size.trim() || row.quantity.trim());
const paisa = (rate: string): bigint | null => {
  if (!RATE.test(rate.trim())) return null;
  const [whole, fraction = ""] = rate.trim().split(".");
  const value = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"));
  return value <= 999_999_900n ? value : null;
};
const rupees = (value: bigint) =>
  `Rs ${(value / 100n).toLocaleString("en-IN")}.${(value % 100n).toString().padStart(2, "0")}`;

function ImportItemCard({
  group,
  index,
  errors,
  canRemove,
  onChange,
  onRemove,
}: {
  group: ImportGroup;
  index: number;
  errors: Record<string, string>;
  canRemove: boolean;
  onChange: (group: ImportGroup) => void;
  onRemove: () => void;
}) {
  const { stock } = useItemByName(group.item);
  const known = stock?.sizes.map((size) => size.size) ?? [];
  const used = new Set(group.sizes.map((row) => row.size.trim().toLowerCase()).filter(Boolean));
  const quick = known.filter((size) => !used.has(size.toLowerCase())).slice(0, 8);
  const setSize = (key: number, patch: Partial<SizeRow>) =>
    onChange({
      ...group,
      sizes: group.sizes.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    });
  return (
    <li className="rounded-xl border bg-card shadow-xs">
      <div className="flex items-start gap-2.5 border-b p-3 sm:p-4">
        <span
          aria-hidden
          className="mt-7 grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground"
        >
          {index + 1}
        </span>
        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,7rem)] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)]">
          <div className="grid min-w-0 content-start gap-1.5">
            <label htmlFor={`import-item-${group.key}`} className="text-[13px] font-medium text-foreground/90">
              Item
            </label>
            <ItemPicker
              id={`import-item-${group.key}`}
              value={group.item}
              onChange={(item) => onChange({ ...group, item })}
              invalid={Boolean(errors[`item.${group.key}`])}
              canManage={false}
            />
            {errors[`item.${group.key}`] ? (
              <p className="text-xs text-destructive">{errors[`item.${group.key}`]}</p>
            ) : null}
          </div>
          <Field id={`import-rate-${group.key}`} label="Rate per piece" error={errors[`rate.${group.key}`]}>
            <Input
              {...fieldProps(`import-rate-${group.key}`, errors[`rate.${group.key}`])}
              aria-label={`Rate per piece, item ${index + 1}`}
              inputMode="decimal"
              placeholder="0.00"
              value={group.rate}
              onChange={(event) => onChange({ ...group, rate: event.target.value })}
            />
          </Field>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="mt-6"
          aria-label={`Remove item ${index + 1}`}
          disabled={!canRemove}
          onClick={onRemove}
        >
          <X aria-hidden />
        </Button>
      </div>
      <div className="grid gap-2 p-3 sm:p-4">
        <div
          aria-hidden
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,7rem)_2rem] gap-2 px-0.5 text-xs font-medium text-muted-foreground"
        >
          <span>Size</span>
          <span className="text-right">Pieces</span>
          <span />
        </div>
        <ul className="grid gap-2">
          {group.sizes.map((row, rowIndex) => {
            const quantity = Number(row.quantity);
            return (
              <li key={row.key} className="grid gap-1">
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,7rem)_2rem] items-center gap-2">
                  <SuggestInput
                    aria-label={`Size, item ${index + 1} row ${rowIndex + 1}`}
                    aria-invalid={errors[`size.${row.key}`] ? true : undefined}
                    autoFocus={row.focus === "size"}
                    suggestions={sizeSuggestions(known, SIZE_SUGGESTIONS)}
                    value={row.size}
                    onChange={(size) => setSize(row.key, { size })}
                    placeholder="e.g. XL or 22"
                    maxLength={20}
                  />
                  <Input
                    aria-label={`Pieces, item ${index + 1} row ${rowIndex + 1}`}
                    aria-invalid={errors[`quantity.${row.key}`] ? true : undefined}
                    autoFocus={row.focus === "pieces"}
                    inputMode="numeric"
                    placeholder="0"
                    className="text-right tabular-nums"
                    value={row.quantity}
                    onChange={(event) => setSize(row.key, { quantity: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && rowIndex === group.sizes.length - 1) {
                        event.preventDefault();
                        if (group.sizes.length < 50)
                          onChange({
                            ...group,
                            sizes: [...group.sizes, { ...emptySize(), focus: "size" }],
                          });
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove size, item ${index + 1} row ${rowIndex + 1}`}
                    disabled={group.sizes.length === 1}
                    onClick={() =>
                      onChange({
                        ...group,
                        sizes: group.sizes.filter((size) => size.key !== row.key),
                      })
                    }
                  >
                    <X aria-hidden />
                  </Button>
                </div>
                {errors[`size.${row.key}`] || errors[`quantity.${row.key}`] ? (
                  <p className="text-xs text-destructive">
                    {[errors[`size.${row.key}`], errors[`quantity.${row.key}`]].filter(Boolean).join(" ")}
                  </p>
                ) : null}
                {filledSize(row) ? (
                  <ItemRowHint
                    name={group.item}
                    size={row.size}
                    adding={Number.isInteger(quantity) && quantity > 0 ? quantity : 0}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
        {errors[`sizes.${group.key}`] ? (
          <p className="text-xs text-destructive">{errors[`sizes.${group.key}`]}</p>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 w-fit"
          disabled={group.sizes.length >= 50}
          onClick={() =>
            onChange({
              ...group,
              sizes: [...group.sizes, { ...emptySize(), focus: "size" }],
            })
          }
        >
          <Plus aria-hidden />
          Add size
        </Button>
        {quick.length > 0 ? (
          <div role="group" aria-label={`Sizes ${group.item} already has`} className="flex flex-wrap gap-1.5">
            {quick.map((size) => (
              <button
                key={size}
                type="button"
                className="h-7 rounded-full border bg-background px-2.5 text-xs font-medium text-muted-foreground"
                onClick={() => {
                  const blank = group.sizes.find((row) => !filledSize(row));
                  if (blank) setSize(blank.key, { size, focus: "pieces" });
                  else if (group.sizes.length < 50)
                    onChange({
                      ...group,
                      sizes: [...group.sizes, { ...emptySize(), size, focus: "pieces" }],
                    });
                }}
              >
                + {size}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </li>
  );
}

/**
 * Records a vendor bill of finished items bought from outside: each line an item, a size, pieces
 * and the bought rate. Choosing an item the factory already has adds the pieces to that item's
 * stock (same sizes), so made and bought pieces are one stock and go out by the same dispatches;
 * each line shows the godown stock before and after. Pass `item` to start the bill with it (from
 * an item's page). Mount with a `key`.
 */
export function ImportDialog({
  item,
  onOpenChange,
  onDone,
}: {
  /** Item name to start the first line with. */
  item?: string;
  onOpenChange: (open: boolean) => void;
  onDone: (importId: string) => void;
}) {
  const create = useCreateImport();
  const vendors = useVendors();
  const articles = useArticleOptions();
  const [vendor, setVendor] = useState("");
  const [billNo, setBillNo] = useState("");
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [groups, setGroups] = useState<ImportGroup[]>(() => [emptyGroup(item)]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const filled = groups.filter((group) => group.item || group.rate.trim() || group.sizes.some(filledSize));
  const sent = filled.flatMap((group) => group.sizes.filter(filledSize).map((row) => ({ group, row })));
  const pieces = sent.reduce(
    (sum, { row }) =>
      sum + (Number.isInteger(Number(row.quantity)) && Number(row.quantity) > 0 ? Number(row.quantity) : 0),
    0,
  );
  const total = sent.reduce((sum, { group, row }) => {
    const rate = paisa(group.rate);
    const quantity = Number(row.quantity);
    return sum + (rate !== null && Number.isSafeInteger(quantity) && quantity > 0 ? rate * BigInt(quantity) : 0n);
  }, 0n);
  const update = (next: ImportGroup) =>
    setGroups((current) => current.map((group) => (group.key === next.key ? next : group)));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const next: Record<string, string> = {};

    if (!vendor.trim()) next.vendor = "Enter the vendor.";

    const itemsSeen = new Set<string>();
    for (const group of filled) {
      const itemKey = nameKey(group.item);
      if (!group.item) next[`item.${group.key}`] = "Choose or add the item.";
      else if (itemsSeen.has(itemKey)) next[`item.${group.key}`] = "Already listed above. Add these sizes there.";
      itemsSeen.add(itemKey);
      if (paisa(group.rate) === null) next[`rate.${group.key}`] = "Rate per piece, e.g. 185.50.";
      const sizes = group.sizes.filter(filledSize);
      if (!sizes.length) next[`sizes.${group.key}`] = "Add at least one size with its pieces.";
      const seen = new Set<string>();
      for (const row of sizes) {
        const size = row.size.trim().toLowerCase();
        const quantity = Number(row.quantity);
        if (!size) next[`size.${row.key}`] = "Enter the size.";
        else if (seen.has(size)) next[`size.${row.key}`] = "Listed twice.";
        seen.add(size);
        if (!row.quantity.trim() || !Number.isInteger(quantity) || quantity < 1 || quantity > 1_000_000)
          next[`quantity.${row.key}`] = "Enter whole pieces from 1 to 1,000,000.";
      }
    }
    if (filled.length === 0) next.lines = "Add at least one item.";
    if (sent.length > 300) next.lines = "Add at most 300 size rows.";
    if (total > 99999999999999n) next.lines = "Bill total is too large.";

    setErrors(next);

    if (Object.keys(next).length > 0) return;

    try {
      const created = await create.mutateAsync({
        importDate: date,
        vendor: vendor.trim(),
        billNo: billNo.trim() || null,
        notes: notes.trim() || null,
        lines: sent.map(({ group, row }) => {
          // An existing item is sent by id: its pieces join that item's stock.
          const existing = articles.data?.find((option) => nameKey(option.name) === nameKey(group.item));

          return {
            article: existing ? { id: existing.id } : { name: group.item, code: null },
            sizeLabel: row.size.trim(),
            quantity: Number(row.quantity),
            rate: Number(group.rate),
          };
        }),
      });

      toast.success(
        `${created.code}: ${created.pieces.toLocaleString("en-IN")} pieces from ${created.vendor} in the godown.`,
      );
      onDone(created.id);
      onOpenChange(false);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      const field: Record<string, string> = {
        article: "item",
        sizeLabel: "size",
        quantity: "quantity",
        rate: "rate",
      };
      // Server paths name the sent lines by index; map them back to the rows on screen.
      const mapped = Object.fromEntries(
        Object.entries(apiError?.details ?? {}).map(([path, messages]) => {
          const match = /^lines\.(\d+)\.(\w+)/.exec(path);
          const line = match ? sent[Number(match[1])] : undefined;
          const name = match ? field[match[2]!] : undefined;

          return [
            line && name ? `${name}.${name === "item" || name === "rate" ? line.group.key : line.row.key}` : path,
            messages[0] ?? "",
          ];
        }),
      );

      setErrors(mapped);
      setFormError(apiError?.message ?? "Could not save the import.");
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Import items</DialogTitle>
          <DialogDescription>
            Finished items bought from another vendor. They go straight into the godown with the factory&apos;s own
            stock and are dispatched the same way.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-5">
          {formError ? <FormAlert>{formError}</FormAlert> : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="import-vendor" label="Vendor" error={errors.vendor}>
              <SuggestInput
                {...fieldProps("import-vendor", errors.vendor)}
                suggestions={vendors.data ?? []}
                value={vendor}
                onChange={setVendor}
                placeholder="e.g. Sharma Hosiery"
                maxLength={100}
              />
            </Field>
            <Field id="import-bill" label="Bill no." description="Optional">
              <Input
                id="import-bill"
                value={billNo}
                maxLength={40}
                placeholder="e.g. B-771"
                onChange={(event) => setBillNo(event.target.value)}
              />
            </Field>
            <Field id="import-date" label="Date">
              <DateField
                id="import-date"
                max={todayISO()}
                value={date}
                onChange={(value) => setDate(value)}
              />
            </Field>
          </div>

          <fieldset className="grid gap-3">
            <legend className="mb-1 text-sm font-semibold">Items bought</legend>
            <ol className="grid gap-3">
              {groups.map((group, index) => (
                <ImportItemCard
                  key={group.key}
                  group={group}
                  index={index}
                  errors={errors}
                  canRemove={groups.length > 1}
                  onChange={update}
                  onRemove={() => setGroups((current) => current.filter((item) => item.key !== group.key))}
                />
              ))}
            </ol>
            <Button
              type="button"
              variant="outline"
              className="w-full border-dashed text-muted-foreground hover:text-foreground"
              disabled={groups.length >= 40}
              onClick={() => setGroups((current) => [...current, emptyGroup()])}
            >
              <Plus aria-hidden />
              Add another item
            </Button>
            {errors.lines ? <p className="text-xs text-destructive">{errors.lines}</p> : null}
          </fieldset>

          <Field id="import-notes" label="Notes" description="Optional">
            <Textarea
              id="import-notes"
              rows={2}
              maxLength={500}
              placeholder="e.g. Transport paid by vendor"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>

          <DialogFooter className="items-center sm:justify-between">
            <p className="text-[13px] text-muted-foreground" aria-live="polite">
              {pieces > 0 ? (
                <>
                  <strong className="text-foreground tabular-nums">{pieces.toLocaleString("en-IN")} pcs</strong> ·{" "}
                  {rupees(total)}
                </>
              ) : null}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <PackagePlus aria-hidden />}
                Add to godown
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One import: the bill, its lines and reversing it. */
export function ImportDetail({ id, onOpenChange }: { id: string; onOpenChange: (open: boolean) => void }) {
  const { data: user } = useCurrentUser();
  const season = useSeason();
  const found = useImport(id, season?.archive ? season.season?.id : undefined);
  const reverse = useReverseImport();
  const [reversing, setReversing] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const canReverse = hasPermission(user, "godown.import");
  const data = found.data;

  const submit = async () => {
    if (reason.trim().length < 3) return setError("Give a reason (at least 3 characters).");

    try {
      const done = await reverse.mutateAsync({ id, reason: reason.trim() });

      toast.success(`${done.code} reversed. Its pieces are out of the godown.`);
      setReversing(false);
      setError(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not reverse.");
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{data ? `${data.code} · ${data.vendor}` : "Import"}</DialogTitle>
          <DialogDescription>
            {data
              ? `${formatDate(data.date)}${data.billNo ? ` · bill ${data.billNo}` : ""} · by ${data.createdBy}`
              : "Loading the import…"}
          </DialogDescription>
        </DialogHeader>

        {!data ? (
          <Skeleton className="h-40" />
        ) : (
          <div className="grid gap-4 text-[13px]">
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full">
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Item</th>
                    <th className="px-3 py-2 text-left font-medium">Size</th>
                    <th className="px-3 py-2 text-right font-medium">Pieces</th>
                    {data.amount !== null ? (
                      <>
                        <th className="px-3 py-2 text-right font-medium">Rate</th>
                        <th className="px-3 py-2 text-right font-medium">Amount</th>
                      </>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.lines.map((line) => (
                    <tr key={`${line.article.id}|${line.sizeLabel}`}>
                      <td className="px-3 py-1.5 font-medium">{line.article.name}</td>
                      <td className="px-3 py-1.5">{line.sizeLabel}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{line.quantity}</td>
                      {data.amount !== null ? (
                        <>
                          <td className="px-3 py-1.5 text-right tabular-nums">
                            {line.rate !== null ? moneyText(line.rate) : ""}
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums">
                            {line.amount !== null ? moneyText(line.amount) : ""}
                          </td>
                        </>
                      ) : null}
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="px-3 py-2" colSpan={2}>
                      Total
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{data.pieces}</td>
                    {data.amount !== null ? (
                      <>
                        <td />
                        <td className="px-3 py-2 text-right tabular-nums">{moneyText(data.amount)}</td>
                      </>
                    ) : null}
                  </tr>
                </tbody>
              </table>
            </div>

            {data.notes ? <p className="rounded-md bg-muted px-3 py-2">{data.notes}</p> : null}

            {data.reversal ? (
              <FormAlert>
                Reversed {formatDate(todayISO(new Date(data.reversal.at)))}
                {data.reversal.by ? ` by ${data.reversal.by}` : ""}: {data.reversal.reason}
              </FormAlert>
            ) : null}

            {reversing ? (
              <div className="grid gap-3 rounded-lg border p-3">
                {error ? <FormAlert>{error}</FormAlert> : null}
                <Field
                  id="import-reverse-reason"
                  label="Why reverse?"
                  description="Its pieces come out of the godown. Not possible while any of them have been dispatched."
                >
                  <Textarea
                    id="import-reverse-reason"
                    rows={2}
                    maxLength={500}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </Field>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setReversing(false)}>
                    Keep it
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={reverse.isPending}
                    onClick={() => void submit()}
                  >
                    {reverse.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                    Reverse {data.code}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}

        <DialogFooter>
          {data && canReverse && data.status === "POSTED" && !reversing ? (
            <Button type="button" variant="outline" onClick={() => setReversing(true)}>
              Reverse…
            </Button>
          ) : null}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function importColumns(showMoney: boolean): DataColumn<VendorImport>[] {
  return [
    {
      id: "date",
      header: "Date",
      className: "hidden sm:table-cell",
      skeleton: { width: "w-20" },
      cell: (row) => <span className="whitespace-nowrap text-muted-foreground">{formatDate(row.date)}</span>,
    },
    {
      id: "number",
      header: "No.",
      skeleton: { width: "w-16" },
      cell: (row) => <span className="font-mono text-xs">{row.code}</span>,
    },
    {
      id: "vendor",
      header: "Vendor",
      hideable: false,
      skeleton: { sub: true, width: "w-28" },
      cell: (row) => (
        <>
          <p className="font-medium">{row.vendor}</p>
          <p className="text-xs text-muted-foreground">{row.billNo ? `Bill ${row.billNo}` : "No bill no."}</p>
        </>
      ),
    },
    {
      id: "items",
      header: "Items",
      className: "hidden md:table-cell",
      skeleton: { width: "w-32" },
      cell: (row) => <span className="line-clamp-2 text-muted-foreground">{row.itemNames}</span>,
    },
    {
      id: "pieces",
      header: "Pieces",
      align: "right",
      skeleton: { width: "w-10" },
      cell: (row) => (
        <span className={cn("tabular-nums", row.status === "REVERSED" && "text-muted-foreground line-through")}>
          {row.pieces.toLocaleString("en-IN")}
        </span>
      ),
    },
    ...(showMoney
      ? [
          {
            id: "amount",
            header: "Amount",
            align: "right" as const,
            className: "hidden sm:table-cell",
            skeleton: { width: "w-16" },
            cell: (row: VendorImport) => (
              <span className="tabular-nums">{row.amount !== null ? moneyText(row.amount) : ""}</span>
            ),
          },
        ]
      : []),
    {
      id: "status",
      header: "Status",
      filter: {
        type: "enum",
        options: [
          { value: "POSTED", label: "In godown" },
          { value: "REVERSED", label: "Reversed" },
        ],
      },
      skeleton: { width: "w-16" },
      cell: (row) =>
        row.status === "REVERSED" ? (
          <StatusChip tone="danger">Reversed</StatusChip>
        ) : (
          <StatusChip tone="success">In godown</StatusChip>
        ),
    },
  ];
}

/** The Imports tab: vendor bills put into the godown. */
export function ImportsTable({
  canImport,
  onImport,
  onOpen,
}: {
  canImport: boolean;
  onImport: () => void;
  onOpen: (importId: string) => void;
}) {
  const { data: user } = useCurrentUser();
  const showMoney = hasPermission(user, "costing.view");
  const columns = importColumns(showMoney);
  const table = useDataTableState(columns);
  const season = useSeason();
  const imports = useImports({
    ...table.params,
    ...(season?.season ? { seasonId: season.season.id } : {}),
    page: table.page,
    pageSize: table.pageSize,
  });
  const data = imports.data;

  return (
    <div className="grid gap-2">
      <DataTable
        id="godown-imports"
        columns={columns}
        rows={data?.imports}
        rowId={(row) => row.id}
        total={data?.total}
        state={table}
        isFetching={imports.isFetching}
        isPlaceholderData={imports.isPlaceholderData}
        error={imports.error}
        onRetry={() => void imports.refetch()}
        searchLabel="Search imports"
        searchPlaceholder="Search vendor, bill, item, IM-no…"
        isEmpty={Object.keys(table.params).length === 0}
        empty={{
          icon: PackagePlus,
          title: "No items imported yet",
          description: canImport
            ? "Use Import items to add finished goods bought from other vendors."
            : "Finished goods bought from other vendors appear here.",
        }}
        toolbarEnd={
          canImport ? (
            <Button variant="outline" onClick={onImport}>
              <PackagePlus aria-hidden />
              Import items
            </Button>
          ) : null
        }
        onRowClick={(row) => onOpen(row.id)}
        rowActions={(row) => <DropdownMenuItem onClick={() => onOpen(row.id)}>Open {row.code}</DropdownMenuItem>}
      />
      {data && data.summary.pieces > 0 ? (
        <p className="text-xs text-muted-foreground">
          {data.summary.pieces.toLocaleString("en-IN")} pieces from {data.summary.vendors}{" "}
          {data.summary.vendors === 1 ? "vendor" : "vendors"}
          {data.summary.amount !== null ? `, ${moneyText(data.summary.amount)} in all` : ""} (reversed bills left out).
        </p>
      ) : null}
    </div>
  );
}
