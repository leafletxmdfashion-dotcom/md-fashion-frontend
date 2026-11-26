"use client";

import { Loader2, PackagePlus, Plus, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { SuggestInput } from "@/components/form/suggest-input";
import { StatusChip } from "@/components/status-chip";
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

interface Line {
  key: number;
  item: string;
  size: string;
  quantity: string;
  rate: string;
}

let nextKey = 1;

const emptyLine = (item = "", rate = ""): Line => ({ key: nextKey++, item, size: "", quantity: "", rate });

/** Paisa as an integer, so the bill total on screen matches the server's to the paisa. */
const paisa = (rate: string) => (RATE.test(rate.trim()) ? Math.round(Number(rate) * 100) : null);

const amountOf = (line: Line) => {
  const rate = paisa(line.rate);
  const quantity = Number(line.quantity);

  return rate !== null && Number.isInteger(quantity) && quantity > 0 ? rate * quantity : null;
};

const rupees = (value: number) => moneyText((value / 100).toFixed(2));

/** One bill line: item, size (the item's own sizes first), pieces, rate, and the stock it joins. */
function ImportLineRow({
  line,
  index,
  errors,
  canRemove,
  onChange,
  onRemove,
}: {
  line: Line;
  index: number;
  errors: Record<string, string>;
  canRemove: boolean;
  onChange: (patch: Partial<Line>) => void;
  onRemove: () => void;
}) {
  const { stock } = useItemByName(line.item);
  const amount = amountOf(line);
  const quantity = Number(line.quantity);
  const error = (name: string) => errors[`${name}.${line.key}`];

  return (
    <tr className="align-top">
      <td className="px-2 py-1.5">
        <ItemPicker
          id={`import-item-${line.key}`}
          value={line.item}
          onChange={(item) => onChange({ item })}
          invalid={Boolean(error("item"))}
          canManage={false}
        />
        {error("item") ? (
          <p className="mt-0.5 text-xs text-destructive">{error("item")}</p>
        ) : (
          <ItemRowHint
            name={line.item}
            size={line.size}
            adding={Number.isInteger(quantity) && quantity > 0 ? quantity : 0}
          />
        )}
      </td>
      <td className="px-2 py-1.5">
        <SuggestInput
          aria-label={`Size, line ${index + 1}`}
          aria-invalid={error("size") ? true : undefined}
          className="h-9"
          suggestions={sizeSuggestions(stock?.sizes.map((size) => size.size) ?? [], SIZE_SUGGESTIONS)}
          value={line.size}
          onChange={(size) => onChange({ size })}
          placeholder="XL"
          maxLength={20}
        />
        {error("size") ? <p className="mt-0.5 text-xs text-destructive">{error("size")}</p> : null}
      </td>
      <td className="px-2 py-1.5">
        <Input
          aria-label={`Pieces, line ${index + 1}`}
          aria-invalid={error("quantity") ? true : undefined}
          inputMode="numeric"
          placeholder="0"
          className="h-9 text-right tabular-nums"
          value={line.quantity}
          onChange={(event) => onChange({ quantity: event.target.value })}
        />
        {error("quantity") ? <p className="mt-0.5 text-xs text-destructive">{error("quantity")}</p> : null}
      </td>
      <td className="px-2 py-1.5">
        <Input
          aria-label={`Rate, line ${index + 1}`}
          aria-invalid={error("rate") ? true : undefined}
          inputMode="decimal"
          placeholder="0.00"
          className="h-9 text-right tabular-nums"
          value={line.rate}
          onChange={(event) => onChange({ rate: event.target.value })}
        />
        {error("rate") ? <p className="mt-0.5 text-xs text-destructive">{error("rate")}</p> : null}
      </td>
      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
        {amount !== null ? rupees(amount) : "—"}
      </td>
      <td className="px-1 py-1.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove line ${index + 1}`}
          disabled={!canRemove}
          onClick={onRemove}
        >
          <X aria-hidden />
        </Button>
      </td>
    </tr>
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
  const [lines, setLines] = useState<Line[]>(() => [emptyLine(item), emptyLine(), emptyLine()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const filled = lines.filter((line) => line.item || line.size.trim() || line.quantity.trim() || line.rate.trim());
  const pieces = filled.reduce(
    (sum, line) => sum + (Number.isInteger(Number(line.quantity)) ? Number(line.quantity) : 0),
    0,
  );
  const total = filled.reduce((sum, line) => sum + (amountOf(line) ?? 0), 0);

  const update = (key: number, patch: Partial<Line>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  // A new line repeats the item and rate above it: a bill usually lists one item in several sizes.
  const addLine = () =>
    setLines((current) => {
      const last = [...current].reverse().find((line) => line.item);

      return [...current, emptyLine(last?.item ?? "", last?.rate ?? "")];
    });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const next: Record<string, string> = {};

    if (!vendor.trim()) next.vendor = "Enter the vendor.";

    const seen = new Set<string>();

    for (const line of filled) {
      const quantity = Number(line.quantity);
      const key = `${nameKey(line.item)}|${line.size.trim().toLowerCase()}`;

      if (!line.item) next[`item.${line.key}`] = "Choose or add the item.";

      if (!line.size.trim()) next[`size.${line.key}`] = "Enter the size.";
      else if (seen.has(key)) next[`size.${line.key}`] = "Listed twice.";

      if (!line.quantity.trim() || !Number.isInteger(quantity) || quantity < 1)
        next[`quantity.${line.key}`] = "Whole pieces, at least 1.";

      if (paisa(line.rate) === null) next[`rate.${line.key}`] = "Rate per piece, e.g. 185.50.";

      seen.add(key);
    }

    if (filled.length === 0) next.lines = "Add at least one item.";

    setErrors(next);

    if (Object.keys(next).length > 0) return;

    try {
      const created = await create.mutateAsync({
        importDate: date,
        vendor: vendor.trim(),
        billNo: billNo.trim() || null,
        notes: notes.trim() || null,
        lines: filled.map((line) => {
          // An existing item is sent by id: its pieces join that item's stock.
          const existing = articles.data?.find((option) => nameKey(option.name) === nameKey(line.item));

          return {
            article: existing ? { id: existing.id } : { name: line.item, code: null },
            sizeLabel: line.size.trim(),
            quantity: Number(line.quantity),
            rate: Number(line.rate),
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
      const field: Record<string, string> = { article: "item", sizeLabel: "size", quantity: "quantity", rate: "rate" };
      // Server paths name the sent lines by index; map them back to the rows on screen.
      const mapped = Object.fromEntries(
        Object.entries(apiError?.details ?? {}).map(([path, messages]) => {
          const match = /^lines\.(\d+)\.(\w+)/.exec(path);
          const line = match ? filled[Number(match[1])] : undefined;
          const name = match ? field[match[2]!] : undefined;

          return [line && name ? `${name}.${line.key}` : path, messages[0] ?? ""];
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
              <Input
                id="import-date"
                type="date"
                max={todayISO()}
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </Field>
          </div>

          <fieldset className="grid gap-2">
            <legend className="mb-1 text-[13px] font-medium text-foreground/90">Items bought</legend>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[44rem] text-[13px]">
                <thead className="bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Item / design</th>
                    <th className="w-28 px-3 py-2 text-left font-medium">Size</th>
                    <th className="w-24 px-3 py-2 text-right font-medium">Pieces</th>
                    <th className="w-32 px-3 py-2 text-right font-medium">Rate (Rs)</th>
                    <th className="w-32 px-3 py-2 text-right font-medium">Amount</th>
                    <th className="w-10">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {lines.map((line, index) => (
                    <ImportLineRow
                      key={line.key}
                      line={line}
                      index={index}
                      errors={errors}
                      canRemove={lines.length > 1}
                      onChange={(patch) => update(line.key, patch)}
                      onRemove={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                    />
                  ))}
                </tbody>
                <tfoot className="border-t bg-muted/30 text-xs">
                  <tr>
                    <td className="px-3 py-2 font-medium" colSpan={2}>
                      Total
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{pieces}</td>
                    <td />
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{rupees(total)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="flex items-center gap-3">
              <Button type="button" variant="ghost" size="sm" disabled={lines.length >= 300} onClick={addLine}>
                <Plus aria-hidden />
                Add line
              </Button>
              {errors.lines ? <p className="text-xs text-destructive">{errors.lines}</p> : null}
            </div>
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
  const found = useImport(id);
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
  const imports = useImports({ ...table.params, page: table.page, pageSize: table.pageSize });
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
