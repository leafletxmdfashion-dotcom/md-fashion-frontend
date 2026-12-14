"use client";

import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ClipboardList,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  Truck,
  Warehouse,
  X,
  GitMerge,
  PackageCheck,
  PackagePlus,
  IndianRupee,
} from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { factoryDay } from "@/lib/dates";
import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { RowMenuItems } from "@/components/row-menu";
import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { SuggestInput } from "@/components/form/suggest-input";
import { Page } from "@/components/page-header";
import { StatCard, StatCardSkeleton } from "@/components/stat-card";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { canCorrect, hasPermission } from "@/features/auth/lib/permissions";
import { formatDate, todayISO } from "@/features/fabric/lib/format";
import { MergeItemsButton, MergeItemsDialog } from "@/features/production/components/item-tools";
import { moneyText } from "@/features/production/lib/format";
import { useSeasonAsOf } from "@/features/seasons/season-context";
import { pieces } from "@/features/stitching/lib/format";
import { NeedsSeason } from "@/features/seasons/season-gate";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import {
  dispatchNumber,
  MOVEMENT_LABEL,
  useCreateDispatch,
  useDispatches,
  useEditDispatch,
  useMovements,
  useParties,
  useSimilarItems,
  useStock,
  type Dispatch,
  type DispatchRow,
  type Movement,
  type MovementType,
  type StockItem,
} from "./godown.api";
import { DispatchFix } from "./dispatch-page";
import { ImportDialog, ImportsTable } from "./imports";

const count = (text: string | undefined) => (text?.trim() ? Number(text) : 0);

/** Items with stock, for the dispatch and count forms. */
function useStockItems() {
  return useStock({ pageSize: 200 });
}

interface DispatchItem {
  articleId: string;
  quantities: Record<string, string>;
}

/** The dispatch's lines grouped per item, as the form holds them. */
function itemsOf(dispatch: Dispatch): DispatchItem[] {
  const grouped = new Map<string, Record<string, string>>();

  for (const line of dispatch.lines) {
    grouped.set(line.article.id, { ...grouped.get(line.article.id), [line.sizeLabel]: String(line.quantity) });
  }

  return [...grouped.entries()].map(([articleId, quantities]) => ({ articleId, quantities }));
}

/** Dispatch goods, or (with `editing`) fix a dispatch: its own pieces count as available again. */
export function DispatchDialog({
  articleId,
  editing,
  onOpenChange,
  onSaved,
}: {
  articleId: string;
  editing?: Dispatch;
  onOpenChange: (open: boolean) => void;
  onSaved?: (dispatch: Dispatch) => void;
}) {
  const stock = useStockItems();
  const parties = useParties();
  const create = useCreateDispatch();
  const update = useEditDispatch();
  const saving = editing ? update : create;
  const [party, setParty] = useState(editing?.party ?? "");
  const [challan, setChallan] = useState(editing?.challan ?? "");
  const [date, setDate] = useState(editing?.date ?? todayISO());
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [items, setItems] = useState<DispatchItem[]>(editing ? itemsOf(editing) : [{ articleId, quantities: {} }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  // Editing: this dispatch's own pieces are back on the shelf for the corrected version.
  const own = (id: string, size?: string) =>
    (editing?.lines ?? [])
      .filter((line) => line.article.id === id && (size === undefined || line.sizeLabel === size))
      .reduce((sum, line) => sum + line.quantity, 0);
  const inStock = (stock.data?.items ?? [])
    .map((item) =>
      editing
        ? {
            ...item,
            balance: item.balance + own(item.article.id),
            sizes: item.sizes.map((size) => ({ ...size, balance: size.balance + own(item.article.id, size.size) })),
          }
        : item,
    )
    .filter((item) => item.balance > 0);
  const itemOf = (id: string) => inStock.find((item) => item.article.id === id);
  const total = items.reduce(
    (sum, entry) => sum + Object.values(entry.quantities).reduce((acc, value) => acc + (count(value) || 0), 0),
    0,
  );

  const lines = items.flatMap((entry) =>
    (itemOf(entry.articleId)?.sizes ?? [])
      .filter((size) => count(entry.quantities[size.size]) > 0)
      .map((size) => ({
        articleId: entry.articleId,
        sizeLabel: size.size,
        quantity: count(entry.quantities[size.size]),
      })),
  );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const next: Record<string, string> = {};

    if (!party.trim()) next.party = "Enter who the goods go to.";

    for (const entry of items) {
      for (const size of itemOf(entry.articleId)?.sizes ?? []) {
        const value = count(entry.quantities[size.size]);
        const key = `${entry.articleId}|${size.size}`;

        if (!Number.isInteger(value) || value < 0) next[key] = "Whole pieces only.";
        else if (value > size.balance) next[key] = `Only ${size.balance} in stock.`;
      }
    }

    if (lines.length === 0) next.lines = "Enter the pieces to dispatch.";

    setErrors(next);

    if (Object.keys(next).length > 0) return;

    try {
      const input = {
        dispatchDate: date,
        party: party.trim(),
        challan: challan.trim() || null,
        notes: notes.trim() || null,
        lines,
      };
      const dispatch = editing ? await update.mutateAsync({ id: editing.id, ...input }) : await create.mutateAsync(input);

      toast.success(
        editing
          ? `${dispatchNumber(dispatch.number)} saved.`
          : `${dispatchNumber(dispatch.number)}: ${pieces(dispatch.pieces)} sent to ${dispatch.party}.`,
      );
      onSaved?.(dispatch);
      onOpenChange(false);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;

      setErrors(
        Object.fromEntries(
          Object.entries(apiError?.details ?? {}).map(([path, messages]) => {
            const line = /^lines\.(\d+)\./.exec(path);
            const sent = line ? lines[Number(line[1])] : undefined;

            return [sent ? `${sent.articleId}|${sent.sizeLabel}` : path, messages[0] ?? ""];
          }),
        ),
      );
      setFormError(apiError?.message ?? "Could not dispatch.");
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit dispatch ${dispatchNumber(editing.number)}` : "Dispatch goods"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Party, challan and notes change in place. A new date or pieces saves a new version; the old one stays in the history."
              : "Finished goods leaving the godown, with the party and challan."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-5">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="dispatch-party" label="Party" error={errors.party}>
              <SuggestInput
                {...fieldProps("dispatch-party", errors.party)}
                suggestions={parties.data ?? []}
                value={party}
                onChange={setParty}
                placeholder="Shop or buyer"
                maxLength={100}
              />
            </Field>
            <Field id="dispatch-challan" label="Challan no." description="Optional">
              <Input
                id="dispatch-challan"
                maxLength={40}
                value={challan}
                onChange={(e) => setChallan(e.target.value)}
              />
            </Field>
            <Field id="dispatch-date" label="Date">
              <DateField
                id="dispatch-date"
                max={todayISO()}
                value={date}
                onChange={(value) => setDate(value)}
              />
            </Field>
          </div>

          {stock.isLoading ? (
            <Skeleton className="h-32" />
          ) : (
            items.map((entry, index) => {
              const item = itemOf(entry.articleId);
              const options = inStock.filter(
                (option) =>
                  option.article.id === entry.articleId ||
                  !items.some((other) => other.articleId === option.article.id),
              );

              return (
                <div key={index} className="grid gap-2 rounded-lg border p-3">
                  <div className="flex items-center gap-2">
                    <Select
                      items={options.map((option) => ({
                        value: option.article.id,
                        label: option.article.name,
                      }))}
                      value={entry.articleId || null}
                      onValueChange={(value) =>
                        setItems((current) =>
                          current.map((other, at) =>
                            at === index ? { articleId: value ?? "", quantities: {} } : other,
                          ),
                        )
                      }
                    >
                      <SelectTrigger className="w-full" aria-label={`Item ${index + 1}`}>
                        <SelectValue placeholder="Choose an item" />
                      </SelectTrigger>
                      <SelectContent>
                        {options.map((option) => (
                          <SelectItem
                            key={option.article.id}
                            value={option.article.id}
                            description={<>{pieces(option.balance)} in stock</>}
                          >
                            {option.article.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {items.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Remove item"
                        onClick={() => setItems((current) => current.filter((_, at) => at !== index))}
                      >
                        <X aria-hidden />
                      </Button>
                    ) : null}
                  </div>
                  {item ? (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {item.sizes
                        .filter((size) => size.balance > 0)
                        .map((size) => {
                          const key = `${item.article.id}|${size.size}`;

                          return (
                            <div key={size.size} className="grid gap-1">
                              <Label
                                htmlFor={`dispatch-${index}-${size.size}`}
                                className="text-xs text-muted-foreground"
                              >
                                {size.size} <span className="tabular-nums">({size.balance})</span>
                              </Label>
                              <Input
                                id={`dispatch-${index}-${size.size}`}
                                aria-label={`Dispatch ${item.article.name} ${size.size}`}
                                aria-invalid={errors[key] ? true : undefined}
                                inputMode="numeric"
                                placeholder="0"
                                className="h-8 text-right tabular-nums"
                                value={entry.quantities[size.size] ?? ""}
                                onChange={(e) =>
                                  setItems((current) =>
                                    current.map((other, at) =>
                                      at === index
                                        ? {
                                            ...other,
                                            quantities: {
                                              ...other.quantities,
                                              [size.size]: e.target.value,
                                            },
                                          }
                                        : other,
                                    ),
                                  )
                                }
                              />
                              {errors[key] ? <p className="text-xs text-destructive">{errors[key]}</p> : null}
                            </div>
                          );
                        })}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
          <div className="flex items-center justify-between gap-2">
            {items.length < inStock.length ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setItems((current) => [...current, { articleId: "", quantities: {} }])}
              >
                <Plus aria-hidden />
                Add another item
              </Button>
            ) : (
              <span />
            )}
            {errors.lines ? <p className="text-xs text-destructive">{errors.lines}</p> : null}
          </div>

          <Field id="dispatch-notes" label="Notes" description="Optional">
            <Textarea
              id="dispatch-notes"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>

          <DialogFooter className="items-center sm:justify-between">
            <p className="text-[13px] text-muted-foreground" aria-live="polite">
              {total > 0 ? (
                <>
                  <strong className="text-foreground tabular-nums">{pieces(total)}</strong> to dispatch
                </>
              ) : null}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving.isPending}>
                {saving.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                {editing ? "Save changes" : "Dispatch"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const fmt = (value: number) => value.toLocaleString("en-IN");

function stockColumns(showMoney: boolean, archive: boolean): DataColumn<StockItem>[] {
  const number = (
    id: "lots" | "inProduction" | "toPack" | "packed" | "imported" | "dispatched",
    header: string,
    tone?: (item: StockItem) => string | false,
  ): DataColumn<StockItem> => ({
    id,
    header,
    align: "right",
    sortable: true,
    filter: { type: "number" },
    className: id === "lots" || id === "dispatched" || id === "imported" ? "hidden lg:table-cell" : undefined,
    skeleton: { width: "w-10" },
    cell: (item) => (
      <span className={cn("tabular-nums", item[id] === 0 ? "text-muted-foreground" : tone?.(item))}>
        {fmt(item[id])}
      </span>
    ),
  });

  return [
    {
      id: "item",
      header: "Item / design",
      sortable: true,
      hideable: false,
      filter: { type: "text", placeholder: "Item or code contains…" },
      skeleton: { sub: true, width: "w-32" },
      cell: (item) => (
        <>
          {archive ? <span className="font-medium">{item.article.name}</span> : <Link
            href={`/godown/${item.article.id}`}
            className="font-medium hover:underline"
            onClick={(event) => event.stopPropagation()}
          >
            {item.article.name}
          </Link>}
          <p className="text-xs text-muted-foreground">{item.article.code}</p>
        </>
      ),
    },
    ...(!archive ? [number("lots", "Lots"), number("inProduction", "In production", () => "text-info"),
      number("toPack", "To pack", () => "font-medium text-warning"), number("packed", "Packed")] : []),
    number("imported", "Imported"),
    {
      id: "balance",
      header: "In godown",
      align: "right",
      sortable: true,
      filter: { type: "number" },
      skeleton: { width: "w-10" },
      cell: (item) => (
        <span className={cn("font-semibold tabular-nums", item.balance === 0 && "text-muted-foreground")}>
          {fmt(item.balance)}
        </span>
      ),
    },
    {
      id: "sizes",
      header: "In godown by size",
      className: "hidden md:table-cell",
      filter: { type: "text", placeholder: "Size, e.g. M" },
      skeleton: { width: "w-32" },
      cell: (item) => {
        const shown = item.sizes.filter((size) => size.balance > 0);

        return shown.length === 0 ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {shown.map((size) => (
              <span
                key={size.size}
                title={`${size.size}: ${size.in} in, ${size.out} out`}
                className="rounded-md bg-muted px-1.5 py-0.5 text-xs tabular-nums"
              >
                <span className="font-medium">{size.size}</span> {size.balance}
              </span>
            ))}
          </div>
        );
      },
    },
    number("dispatched", "Dispatched"),
    ...(showMoney
      ? [
          {
            id: "value",
            header: "Stock value",
            align: "right" as const,
            sortable: true,
            filter: { type: "number" as const },
            className: "hidden md:table-cell",
            skeleton: { width: "w-16" },
            cell: (item: StockItem) =>
              item.value === null || item.balance === 0 ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                <span
                  className="tabular-nums"
                  title={item.provisional ? "At cost · provisional: a lot behind it is still open" : "At cost"}
                >
                  {moneyText(item.value)}
                  {item.provisional ? <span className="text-muted-foreground">*</span> : null}
                </span>
              ),
          },
        ]
      : []),
    {
      id: "lastMovement",
      header: "Last movement",
      className: "hidden xl:table-cell",
      sortable: true,
      filter: { type: "date" },
      skeleton: { width: "w-20" },
      cell: (item) => (
        <span className="whitespace-nowrap text-muted-foreground">
          {item.lastMovementAt ? formatDate(factoryDay(item.lastMovementAt)) : "—"}
        </span>
      ),
    },
  ];
}

const STOCK_VIEWS = [
  { value: "", label: "All items" },
  { value: "in", label: "In godown" },
  { value: "production", label: "In production" },
  { value: "pack", label: "To pack" },
] as const;

/** One row per item (design), every lot added together; a row opens the item's page. */
function StockTable({
  canManage,
  onDispatch,
}: {
  canManage: boolean;
  onDispatch: (articleId: string) => void;
}) {
  const { data: user } = useCurrentUser();
  const showMoney = hasPermission(user, "costing.view");
  const asOf = useSeasonAsOf();
  const archive = Boolean(asOf.asOf);
  const columns = useMemo(() => stockColumns(showMoney, archive), [showMoney, archive]);
  const table = useDataTableState(columns, ["stock"]);
  const view = archive && ["production", "pack"].includes(table.filters.stock ?? "") ? "" : (table.filters.stock ?? "");
  // Search, filters and sort run on the server, so the list and its export always agree.
  const columnParams = Object.fromEntries(Object.entries(table.params).filter(([key]) => key !== "stock" &&
    !(archive && /^(lots|inProduction|toPack|packed)(Min|Max)?$/.test(key))));
  const params = {
    ...columnParams,
    inStock: view === "in" ? "true" : undefined,
    inProductionMin: view === "production" ? "1" : columnParams.inProductionMin,
    toPackMin: view === "pack" ? "1" : columnParams.toPackMin,
  };
  const stock = useStock({ ...params, ...asOf, page: table.page, pageSize: table.pageSize });

  return (
    <DataTable
      id="godown-items"
      columns={columns}
      rows={stock.data?.items}
      rowId={(item) => item.article.id}
      total={stock.data?.total}
      state={table}
      isFetching={stock.isFetching}
      isPlaceholderData={stock.isPlaceholderData}
      error={stock.error}
      onRetry={() => void stock.refetch()}
      searchLabel="Search items"
      searchPlaceholder="Search item, code or size…"
      exportPath="/godown/stock/export"
      exportParams={{ ...params, ...asOf }}
      isEmpty={stock.data?.total === 0 && Object.keys(columnParams).length === 0 && !view}
      empty={{
        icon: Warehouse,
        title: "No items yet",
        description: "Items appear here once a lot is cut; packed pieces reach the godown automatically.",
      }}
      {...(!archive ? { rowHref: (item: StockItem) => `/godown/${item.article.id}` } : {})}
      {...(!archive
        ? {
            rowActions: (item: StockItem) => (
              <RowMenuItems
                items={[
                  { group: "open", label: "Open item", href: `/godown/${item.article.id}` },
                  {
                    group: "workflow",
                    label: "Dispatch",
                    icon: Truck,
                    onSelect: () => onDispatch(item.article.id),
                    hidden: !canManage || item.balance === 0,
                  },
                ]}
              />
            ),
          }
        : {})}
      toolbarStart={
        <SegmentedControl
          aria-label="Show"
          value={view as (typeof STOCK_VIEWS)[number]["value"]}
          onValueChange={(value) => table.setFilters({ stock: value })}
          options={archive ? STOCK_VIEWS.slice(0, 2) : STOCK_VIEWS}
        />
      }
    />
  );
}

/** Items whose names look like the same design, with a one-click way into merging them. */
function SimilarItems() {
  const similar = useSimilarItems(true);
  const [merging, setMerging] = useState<{ targetId: string; sourceIds: string[]; key: number } | null>(null);
  const [hidden, setHidden] = useState(false);
  const groups = similar.data ?? [];

  if (hidden || groups.length === 0) return null;

  return (
    <section
      className="grid gap-3 rounded-lg border border-warning/35 bg-warning-soft/40 p-4"
      aria-labelledby="similar-items"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <GitMerge className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <div>
            <h2 id="similar-items" className="text-[13px] font-semibold">
              {groups.length === 1 ? "1 group of items looks" : `${groups.length} groups of items look`} like the same
              design
            </h2>
            <p className="text-xs text-muted-foreground">
              Merge them so every lot and all stock of the design show as one item.
            </p>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setHidden(true)}>
          Hide
        </Button>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {groups.slice(0, 6).map((group) => (
          <li
            key={group.items.map((item) => item.id).join()}
            className="flex items-center justify-between gap-3 rounded-md border bg-card px-3 py-2"
          >
            <p className="min-w-0 truncate text-[13px]">
              {group.items.map((item, index) => (
                <span key={item.id}>
                  {index > 0 ? <span className="text-muted-foreground"> · </span> : null}
                  <span className={index === 0 ? "font-medium" : undefined}>{item.name}</span>
                </span>
              ))}
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setMerging({
                  targetId: group.items[0]!.id,
                  sourceIds: group.items.slice(1).map((item) => item.id),
                  key: Date.now(),
                })
              }
            >
              Review
            </Button>
          </li>
        ))}
      </ul>
      {merging ? (
        <MergeItemsDialog
          key={merging.key}
          initial={merging}
          onOpenChange={(open) => (open ? undefined : setMerging(null))}
        />
      ) : null}
    </section>
  );
}

const MOVEMENT_COLUMNS: DataColumn<Movement>[] = [
  {
    id: "date",
    header: "Date",
    sortable: true,
    filter: { type: "date" },
    season: true,
    skeleton: { width: "w-20" },
    cell: (row) => <span className="whitespace-nowrap">{formatDate(row.date)}</span>,
  },
  {
    id: "item",
    header: "Item",
    sortable: true,
    hideable: false,
    filter: { type: "text", placeholder: "Item contains…" },
    skeleton: { width: "w-28" },
    cell: (row) => <span className="font-medium">{row.article.name}</span>,
  },
  {
    id: "size",
    header: "Size",
    sortable: true,
    filter: { type: "text", placeholder: "Size, e.g. M" },
    skeleton: { width: "w-10" },
    cell: (row) => row.sizeLabel,
  },
  {
    id: "type",
    header: "Movement",
    sortable: true,
    filter: {
      type: "enum",
      // SAFETY: MOVEMENT_LABEL is keyed by exactly the MovementType values.
      options: (Object.keys(MOVEMENT_LABEL) as MovementType[]).map((value) => ({
        value,
        label: MOVEMENT_LABEL[value],
      })),
    },
    skeleton: { sub: true, width: "w-24" },
    cell: (row) => (
      <>
        <p>{MOVEMENT_LABEL[row.type]}</p>
        <p className="text-xs text-muted-foreground">
          {[row.lotNumber, row.reference, row.reason].filter(Boolean).join(" · ")}
        </p>
      </>
    ),
  },
  {
    id: "quantity",
    header: "Pieces",
    align: "right",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-10" },
    cell: (row) => (
      <span className={cn("font-semibold tabular-nums", row.direction === "IN" ? "text-success" : "text-destructive")}>
        {row.direction === "IN" ? "+" : "−"}
        {row.quantity}
      </span>
    ),
  },
];

/** Every stock movement; one item's only when articleId is given (its own page). */
export function MovementsTable({ articleId }: { articleId?: string }) {
  const table = useDataTableState(MOVEMENT_COLUMNS);
  const params = articleId ? { ...table.params, articleId } : table.params;
  const moves = useMovements({ ...params, page: table.page, pageSize: table.pageSize });

  return (
    <div className="grid gap-2">
      <DataTable
        id="godown-movements"
        columns={MOVEMENT_COLUMNS}
        rows={moves.data?.movements}
        rowId={(row) => row.id}
        total={moves.data?.total}
        state={table}
        isFetching={moves.isFetching}
        isPlaceholderData={moves.isPlaceholderData}
        error={moves.error}
        onRetry={() => void moves.refetch()}
        searchLabel="Search movements"
        searchPlaceholder="Search item, lot, party, reason…"
        isEmpty={Object.keys(table.params).length === 0}
        empty={{ icon: ClipboardList, title: "No stock movements yet" }}
        exportPath="/godown/movements/export"
        exportParams={params}
        // A dispatch or import opens its own page; other movements have no page of their own.
        rowHref={(row) =>
          row.dispatchId
            ? `/godown/dispatches/${row.dispatchId}`
            : row.importId
              ? `/godown/imports/${row.importId}`
              : undefined
        }
      />
    </div>
  );
}

const DISPATCH_STATUS = {
  POSTED: { label: "Dispatched", tone: "success" },
  REVERSED: { label: "Reversed", tone: "danger" },
} as const;

const DISPATCH_COLUMNS: DataColumn<DispatchRow>[] = [
  {
    id: "date",
    header: "Date",
    sortable: true,
    filter: { type: "date" },
    season: true,
    skeleton: { sub: true, width: "w-20" },
    cell: (row) => (
      <>
        <p className="whitespace-nowrap">{formatDate(row.date)}</p>
        <p className="font-mono text-xs text-muted-foreground">{dispatchNumber(row.number)}</p>
      </>
    ),
  },
  {
    id: "party",
    header: "Party",
    sortable: true,
    hideable: false,
    filter: { type: "text", placeholder: "Party contains…" },
    skeleton: { sub: true, width: "w-28" },
    cell: (row) => (
      <>
        <p className="font-medium">{row.party}</p>
        <p className="text-xs text-muted-foreground">{row.challan ? `Challan ${row.challan}` : "No challan"}</p>
      </>
    ),
  },
  {
    id: "items",
    header: "Items",
    className: "hidden md:table-cell",
    skeleton: { width: "w-28" },
    cell: (row) => <span className="text-muted-foreground">{row.items}</span>,
  },
  {
    id: "pieces",
    header: "Pieces",
    align: "right",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-10" },
    cell: (row) => <span className="font-medium tabular-nums">{row.pieces}</span>,
  },
  {
    id: "status",
    header: "Status",
    sortable: true,
    filter: {
      type: "enum",
      options: [
        { value: "POSTED", label: "Dispatched" },
        { value: "REVERSED", label: "Deleted" },
      ],
    },
    skeleton: { width: "w-16" },
    cell: (row) => <StatusChip tone={DISPATCH_STATUS[row.status].tone}>{DISPATCH_STATUS[row.status].label}</StatusChip>,
  },
];

function DispatchTable({ onFix }: { onFix: (row: DispatchRow, action: "edit" | "delete") => void }) {
  const { data: user } = useCurrentUser();
  const table = useDataTableState(DISPATCH_COLUMNS, ["deleted"]);
  const showDeleted = table.filters.deleted === "1";
  const dispatches = useDispatches({
    ...table.params,
    page: table.page,
    pageSize: table.pageSize,
  });

  return (
    <div className="grid gap-2">
      <DataTable
        id="godown-dispatches"
        columns={DISPATCH_COLUMNS}
        rows={dispatches.data?.dispatches}
        rowId={(row) => row.id}
        total={dispatches.data?.total}
        state={table}
        isFetching={dispatches.isFetching}
        isPlaceholderData={dispatches.isPlaceholderData}
        error={dispatches.error}
        onRetry={() => void dispatches.refetch()}
        searchLabel="Search dispatches"
        searchPlaceholder="Search party, challan, DS-no…"
        isEmpty={Object.keys(table.params).length === 0}
        empty={{ icon: Truck, title: "Nothing dispatched yet" }}
        exportPath="/godown/dispatches/export"
        toolbarEnd={
          <Button
            variant={showDeleted ? "secondary" : "outline"}
            aria-pressed={showDeleted}
            onClick={() => table.setFilters({ deleted: showDeleted ? "" : "1" })}
          >
            {showDeleted ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            {showDeleted ? "Hide deleted" : "Show deleted"}
          </Button>
        }
        rowHref={(row) => `/godown/dispatches/${row.id}`}
        rowActions={(row) => {
          const editable = row.status === "POSTED" && canCorrect(user, "godown.manage", row);

          return (
            <RowMenuItems
              items={[
                { group: "open", label: "Open dispatch", href: `/godown/dispatches/${row.id}` },
                { group: "edit", label: "Edit", onSelect: () => onFix(row, "edit"), hidden: !editable },
                { group: "delete", label: "Delete", onSelect: () => onFix(row, "delete"), hidden: !editable },
              ]}
            />
          );
        }}
      />
    </div>
  );
}

const TABS = ["stock", "movements", "dispatches", "imports"] as const;

export function GodownPage() {
  const { data: user } = useCurrentUser();
  const { filters, resetTo: setFilters } = useUrlFilters(["tab"]);
  const tab = (TABS as readonly string[]).includes(filters.tab ?? "") ? filters.tab! : "stock";
  const asOf = useSeasonAsOf();
  const overview = useStock({ pageSize: 1, ...asOf }).data;
  const summary = overview?.summary;
  const router = useRouter();
  const [dialog, setDialog] = useState<{ kind: "dispatch"; articleId: string; key: number } | null>(null);
  const [fixing, setFixing] = useState<{ id: string; action: "edit" | "delete"; key: string } | null>(null);
  const [importing, setImporting] = useState(0);
  const canManage = hasPermission(user, "godown.manage");
  const canImport = hasPermission(user, "godown.import");
  const canMerge = hasPermission(user, "production.manage");
  const close = (value: boolean) => (value ? undefined : setDialog(null));

  return (
    <RequirePermission permission="godown.view" title="Godown">
      <Page
        title="Godown"
        description="Every item and design with all its lots together: in production, to pack and in the godown. Open an item for its sizes and lots."
        actions={
          canManage || canMerge || canImport ? (
            <>
              {canMerge ? <MergeItemsButton /> : null}
              <NeedsSeason>
                {canImport ? (
                  <Button variant="outline" onClick={() => setImporting(Date.now())}>
                    <PackagePlus aria-hidden />
                    Import items
                  </Button>
                ) : null}
                {canManage ? (
                  <Button onClick={() => setDialog({ kind: "dispatch", articleId: "", key: Date.now() })}>
                    <Truck aria-hidden />
                    Dispatch
                  </Button>
                ) : null}
              </NeedsSeason>
            </>
          ) : null
        }
      >
        <div className="grid gap-5">
          {asOf.asOf ? <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">Stock and movements are shown at season close. Current production queues and item details are available in the current season.</p> : null}
          <div
            className={cn(
              "grid grid-cols-2 gap-3",
              overview?.totals.value !== null && overview?.totals.value !== undefined
                ? "lg:grid-cols-5"
                : "lg:grid-cols-4",
            )}
          >
            {summary ? (
              <>
                <StatCard
                  label="Pieces in stock"
                  icon={Warehouse}
                  value={summary.pieces.toLocaleString("en-IN")}
                  context={`${summary.items} ${summary.items === 1 ? "item" : "items"} · ${summary.sizes} ${summary.sizes === 1 ? "size" : "sizes"}`}
                  onClick={() => setFilters({ tab: "" })}
                />
                <StatCard
                  label={asOf.asOf ? "In this season" : "In this month"}
                  icon={ArrowDownToLine}
                  value={summary.inThisMonth.toLocaleString("en-IN")}
                  context="Packed and imported into the godown"
                  tone="success"
                  onClick={() => setFilters({ tab: "movements" })}
                />
                <StatCard
                  label={asOf.asOf ? "Out this season" : "Out this month"}
                  icon={ArrowUpFromLine}
                  value={summary.outThisMonth.toLocaleString("en-IN")}
                  context="Dispatched and counted out"
                  onClick={() => setFilters({ tab: "dispatches" })}
                />
                {!asOf.asOf ? <StatCard
                  label="To pack"
                  icon={PackageCheck}
                  value={(overview?.totals.toPack ?? 0).toLocaleString("en-IN")}
                  context={`${(overview?.totals.inProduction ?? 0).toLocaleString("en-IN")} still in production`}
                  tone={overview?.totals.toPack ? "warning" : "default"}
                  href="/packing"
                /> : null}
                {overview?.totals.value !== null && overview?.totals.value !== undefined ? (
                  <StatCard
                    label="Stock value"
                    icon={IndianRupee}
                    value={moneyText(overview.totals.value)}
                    context="At cost: lot cost per piece, import bill rate"
                    {...(!asOf.asOf ? { href: "/reports?report=finished-goods" } : {})}
                  />
                ) : null}
              </>
            ) : (
              Array.from({ length: 4 }, (_, index) => <StatCardSkeleton key={index} />)
            )}
          </div>
          {canMerge ? <SimilarItems /> : null}
          <Tabs value={tab} onValueChange={(value) => setFilters({ tab: value === "stock" ? "" : String(value) })}>
            <TabsList>
              <TabsTrigger value="stock">Items</TabsTrigger>
              <TabsTrigger value="movements">In & out</TabsTrigger>
              <TabsTrigger value="dispatches">Dispatches</TabsTrigger>
              <TabsTrigger value="imports">Imports</TabsTrigger>
            </TabsList>
          </Tabs>
          {tab === "stock" ? (
            <StockTable
              canManage={canManage}
              onDispatch={(articleId) => setDialog({ kind: "dispatch", articleId, key: Date.now() })}
            />
          ) : tab === "movements" ? (
            <MovementsTable />
          ) : tab === "imports" ? (
            <ImportsTable canImport={canImport} onImport={() => setImporting(Date.now())} />
          ) : (
            <DispatchTable onFix={(row, action) => setFixing({ id: row.id, action, key: `${action}:${row.id}` })} />
          )}
        </div>
        {dialog?.kind === "dispatch" ? (
          <DispatchDialog key={dialog.key} articleId={dialog.articleId} onOpenChange={close} />
        ) : null}
        {importing ? (
          <ImportDialog
            key={importing}
            onOpenChange={(value) => (value ? undefined : setImporting(0))}
            onDone={(id) => router.push(`/godown/imports/${id}`)}
          />
        ) : null}
        {fixing ? <DispatchFix key={fixing.key} id={fixing.id} action={fixing.action} onDone={() => setFixing(null)} /> : null}
      </Page>
    </RequirePermission>
  );
}
