"use client";

import { Loader2, Plus, Recycle, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { SuggestInput } from "@/components/form/suggest-input";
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
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { todayISO } from "@/features/fabric/lib/format";
import { sizeSuggestions, useItemByName } from "@/features/godown/item-stock";
import { ItemPicker } from "@/features/production/components/item-tools";
import { useKarigarOptions } from "@/features/production/hooks/use-production";
import { nameKey } from "@/features/production/lib/form-model";
import { ApiError } from "@/lib/api-client";

import { useMakeFromWastage } from "../api/wastage.api";
import { useTeams } from "../hooks/use-stitching";
import { pieces } from "../lib/format";
import { AssigneePicker, type Assignee } from "./assignee-picker";

const WORK_SUGGESTIONS = ["Full stitching", "Overlock", "Hemming", "Buttoning"];

/** Sizes the factory uses, offered while typing; any size can be typed. */
const SIZE_SUGGESTIONS = ["S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "20", "22", "24", "26", "28", "30", "32", "34"];

const STITCHING_FIRST: readonly string[] = ["KARIGAR", "STITCHING_SUPERVISOR"];

const RATE = /^\d{1,5}(\.\d{1,2})?$/;

/** Size, pieces and remove: one grid so the columns line up on every row and screen. */
const SIZE_GRID =
  "grid grid-cols-[minmax(0,1fr)_minmax(0,7rem)_2rem] gap-2 pointer-coarse:grid-cols-[minmax(0,1fr)_minmax(0,7rem)_2.5rem]";

interface SizeRow {
  key: number;
  size: string;
  quantity: string;
  /** Which field to focus when the row first appears. */
  focus?: "size" | "pieces";
}

/** One item made: chosen once, then its sizes listed under it. */
interface ItemGroup {
  key: number;
  item: string;
  sizes: SizeRow[];
}

let nextKey = 1;

const sizeRow = (size = "", focus?: SizeRow["focus"]): SizeRow => ({ key: nextKey++, size, quantity: "", focus });

const itemGroup = (): ItemGroup => ({ key: nextKey++, item: "", sizes: [sizeRow(), sizeRow()] });

const filledSize = (row: SizeRow) => Boolean(row.size.trim() || row.quantity.trim());

const filledGroup = (group: ItemGroup) => Boolean(group.item || group.sizes.some(filledSize));

const piecesOf = (row: SizeRow) => {
  const quantity = Number(row.quantity);

  return row.quantity.trim() && Number.isInteger(quantity) && quantity > 0 ? quantity : 0;
};

/** One item card: the item, its sizes with pieces, and quick-add of the item's known sizes. */
function ItemCard({
  group,
  number,
  errors,
  canManage,
  canRemove,
  onChange,
  onRemove,
}: {
  group: ItemGroup;
  number: number;
  errors: Record<string, string>;
  canManage: boolean;
  canRemove: boolean;
  onChange: (next: ItemGroup) => void;
  onRemove: () => void;
}) {
  const { article, stock } = useItemByName(group.item);
  const known = stock?.sizes.map((size) => size.size) ?? [];
  const used = new Set(group.sizes.map((row) => row.size.trim().toLowerCase()).filter(Boolean));
  const quick = known.filter((size) => !used.has(size.toLowerCase())).slice(0, 8);
  const subtotal = group.sizes.reduce((sum, row) => sum + piecesOf(row), 0);
  const itemError = errors[`item.${group.key}`];

  const setSize = (key: number, patch: Partial<SizeRow>) =>
    onChange({ ...group, sizes: group.sizes.map((row) => (row.key === key ? { ...row, ...patch } : row)) });

  // A known size fills the first blank row (else a new one) and moves on to its pieces.
  const addSize = (size = "") => {
    const blank = size ? group.sizes.find((row) => !filledSize(row)) : undefined;
    const focus = size ? "pieces" : "size";

    onChange({
      ...group,
      sizes: blank
        ? group.sizes.map((row) => (row.key === blank.key ? { ...row, size, focus } : row))
        : [...group.sizes, sizeRow(size, focus)],
    });
  };

  return (
    <li className="rounded-xl border bg-card shadow-xs">
      <div className="flex items-start gap-2.5 border-b p-3 sm:p-4">
        <span
          aria-hidden
          className="mt-1.5 grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-muted-foreground tabular-nums"
        >
          {number}
        </span>
        <div className="grid min-w-0 flex-1 gap-1">
          <label htmlFor={`wastage-item-${group.key}`} className="sr-only">
            Item {number}
          </label>
          <ItemPicker
            id={`wastage-item-${group.key}`}
            value={group.item}
            onChange={(item) => onChange({ ...group, item })}
            invalid={Boolean(itemError)}
            canManage={canManage}
          />
          {itemError ? (
            <p id={`wastage-item-${group.key}-error`} className="text-xs text-destructive">
              {itemError}
            </p>
          ) : group.item && !article ? (
            <p className="text-xs text-muted-foreground">New item: added when saved.</p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="mt-0.5 text-muted-foreground hover:text-destructive"
          aria-label={`Remove item ${number}`}
          disabled={!canRemove}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>

      <div className="grid gap-2 p-3 sm:p-4">
        <div aria-hidden className={`${SIZE_GRID} px-0.5 text-xs font-medium text-muted-foreground`}>
          <span>Size</span>
          <span className="text-right">Pieces</span>
          <span />
        </div>
        <ul className="grid gap-2">
          {group.sizes.map((row, index) => {
            const sizeError = errors[`size.${row.key}`];
            const quantityError = errors[`quantity.${row.key}`];

            return (
              <li key={row.key} className="grid gap-1">
                <div className={`${SIZE_GRID} items-center`}>
                  <SuggestInput
                    aria-label={`Size, item ${number} row ${index + 1}`}
                    aria-invalid={sizeError ? true : undefined}
                    autoFocus={row.focus === "size"}
                    suggestions={sizeSuggestions(known, SIZE_SUGGESTIONS)}
                    value={row.size}
                    onChange={(size) => setSize(row.key, { size })}
                    placeholder="e.g. XL or 22"
                    maxLength={20}
                  />
                  <Input
                    aria-label={`Pieces, item ${number} row ${index + 1}`}
                    aria-invalid={quantityError ? true : undefined}
                    autoFocus={row.focus === "pieces"}
                    inputMode="numeric"
                    placeholder="0"
                    className="text-right tabular-nums"
                    value={row.quantity}
                    onChange={(event) => setSize(row.key, { quantity: event.target.value })}
                    onKeyDown={(event) => {
                      // Enter on the last row starts the next size instead of saving the form.
                      if (event.key !== "Enter" || index !== group.sizes.length - 1) return;

                      event.preventDefault();
                      addSize();
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground"
                    aria-label={`Remove size, item ${number} row ${index + 1}`}
                    disabled={group.sizes.length === 1}
                    onClick={() => onChange({ ...group, sizes: group.sizes.filter((item) => item.key !== row.key) })}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
                {sizeError || quantityError ? (
                  <p className="text-xs text-destructive">{[sizeError, quantityError].filter(Boolean).join(" ")}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
        {errors[`sizes.${group.key}`] ? (
          <p className="text-xs text-destructive">{errors[`sizes.${group.key}`]}</p>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-2"
            disabled={group.sizes.length >= 50}
            onClick={() => addSize()}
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
                  className="h-7 rounded-full border bg-background px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none pointer-coarse:h-9"
                  onClick={() => addSize(size)}
                >
                  + {size}
                </button>
              ))}
            </div>
          ) : null}
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            {subtotal > 0 ? pieces(subtotal) : "No pieces yet"}
          </span>
        </div>
      </div>
    </li>
  );
}

/**
 * Lists the items stitched from wastage: each item chosen once with its sizes and pieces under it,
 * and the team or karigar who stitches them. Wastage itself is not weighed or costed. Each item
 * becomes a lot of its own (W-…), already issued to that team, then received, packed and stored
 * like any other. Mount with a `key`.
 */
export function WastageDialog({
  onOpenChange,
  onMade,
}: {
  onOpenChange: (open: boolean) => void;
  /** Called with the first new entry's id. */
  onMade: (entryId: string) => void;
}) {
  const { data: user } = useCurrentUser();
  const teams = useTeams({ activeOnly: true, kind: "JOGADI" });
  const karigars = useKarigarOptions();
  const make = useMakeFromWastage();
  const [assignee, setAssignee] = useState<Assignee>("");
  const [operation, setOperation] = useState("Full stitching");
  const [rate, setRate] = useState("");
  const [entryDate, setEntryDate] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [groups, setGroups] = useState<ItemGroup[]>(() => [itemGroup()]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const canManage = hasPermission(user, "production.manage");
  const people = [...(karigars.data ?? [])].sort(
    (a, b) =>
      Number(STITCHING_FIRST.includes(b.category)) - Number(STITCHING_FIRST.includes(a.category)) ||
      a.name.localeCompare(b.name),
  );
  const team = teams.data?.find((item) => `team:${item.id}` === assignee);
  const person = people.find((item) => `karigar:${item.id}` === assignee);
  const filled = groups.filter(filledGroup);
  const total = filled.reduce((sum, group) => sum + group.sizes.reduce((part, row) => part + piecesOf(row), 0), 0);
  const items = new Set(filled.filter((group) => group.item).map((group) => nameKey(group.item))).size;

  const updateGroup = (next: ItemGroup) =>
    setGroups((current) => current.map((group) => (group.key === next.key ? next : group)));

  const submit = async () => {
    setFormError(null);

    const next: Record<string, string> = {};

    if (!assignee) next.assignee = "Choose a Jogadi team or a karigar.";

    if (!operation.trim()) next.operation = "Enter the work, e.g. Full stitching.";

    if (rate.trim() && !RATE.test(rate.trim())) next.rate = "Enter the rate per piece, e.g. 12.50, or leave it blank.";

    const itemsSeen = new Set<string>();

    for (const group of filled) {
      const sizes = group.sizes.filter(filledSize);
      const sizesSeen = new Set<string>();

      if (!group.item) next[`item.${group.key}`] = "Choose or add the item made.";
      else if (itemsSeen.has(nameKey(group.item)))
        next[`item.${group.key}`] = "Already listed above. Add these sizes there.";

      itemsSeen.add(nameKey(group.item));

      if (sizes.length === 0) next[`sizes.${group.key}`] = "Add at least one size with its pieces.";

      for (const row of sizes) {
        const quantity = Number(row.quantity);
        const size = row.size.trim().toLowerCase();

        if (!size) next[`size.${row.key}`] = "Enter the size.";
        else if (sizesSeen.has(size)) next[`size.${row.key}`] = "Listed twice.";

        if (!row.quantity.trim() || !Number.isInteger(quantity) || quantity < 1)
          next[`quantity.${row.key}`] = "Whole pieces, at least 1.";

        sizesSeen.add(size);
      }
    }

    if (filled.length === 0) next.lines = "Add at least one item with its pieces.";

    setErrors(next);

    if (Object.keys(next).length > 0) return;

    // Every size of every item, in order; kept to map server errors back to the cards.
    const sent = filled.flatMap((group) => group.sizes.filter(filledSize).map((row) => ({ group, row })));

    try {
      const entries = await make.mutateAsync({
        entryDate,
        operation: operation.trim(),
        rate: rate.trim() ? Number(rate) : null,
        ...(assignee.startsWith("team:")
          ? { teamId: assignee.slice("team:".length) }
          : { karigarId: assignee.slice("karigar:".length) }),
        notes: notes.trim() || null,
        lines: sent.map(({ group, row }) => ({
          article: { name: group.item, code: null },
          sizeLabel: row.size.trim(),
          quantity: Number(row.quantity),
        })),
      });
      const made = entries.reduce((sum, entry) => sum + entry.pieces, 0);
      const to = entries[0]?.issue?.teamName ?? "the team";

      toast.success(
        entries.length === 1
          ? `${entries[0]!.code}: ${pieces(made)} of ${entries[0]!.article.name} made as ${entries[0]!.lot.lotNumber}, issued to ${to}.`
          : `${pieces(made)} of ${entries.length} items made (${entries.map((entry) => entry.lot.lotNumber).join(", ")}), issued to ${to}.`,
      );

      if (entries[0]) onMade(entries[0].id);

      onOpenChange(false);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      // Server paths name the sent lines by index; map them back to the card and size row.
      const mapped = Object.fromEntries(
        Object.entries(apiError?.details ?? {}).map(([path, messages]) => {
          const match = /^lines\.(\d+)\.(\w+)/.exec(path);
          const line = match ? sent[Number(match[1])] : undefined;
          const key = !line
            ? path === "teamId" || path === "karigarId"
              ? "assignee"
              : path
            : match![2] === "article"
              ? `item.${line.group.key}`
              : match![2] === "sizeLabel"
                ? `size.${line.row.key}`
                : `quantity.${line.row.key}`;

          return [key, messages[0] ?? ""];
        }),
      );

      setErrors(mapped);
      setFormError(apiError?.message ?? "Could not save.");
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Make from wastage</DialogTitle>
          <DialogDescription>
            Choose each item stitched from leftover pieces and list its sizes. Every item becomes a lot of its own,
            already with the team, and goes on to receiving, packing and the godown like any other.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          noValidate
          className="grid gap-6"
        >
          {formError ? <FormAlert>{formError}</FormAlert> : null}

          <section aria-labelledby="wastage-items-title" className="grid gap-3">
            <div className="flex items-baseline justify-between gap-3">
              <h3 id="wastage-items-title" className="text-sm font-semibold">
                Items made
              </h3>
              <p className="text-xs text-muted-foreground tabular-nums">
                {total > 0 ? `${pieces(total)} · ${items} ${items === 1 ? "item" : "items"}` : null}
              </p>
            </div>
            <ol className="grid gap-3">
              {groups.map((group, index) => (
                <ItemCard
                  key={group.key}
                  group={group}
                  number={index + 1}
                  errors={errors}
                  canManage={canManage}
                  canRemove={groups.length > 1}
                  onChange={updateGroup}
                  onRemove={() => setGroups((current) => current.filter((item) => item.key !== group.key))}
                />
              ))}
            </ol>
            <Button
              type="button"
              variant="outline"
              className="w-full border-dashed text-muted-foreground hover:text-foreground"
              disabled={groups.length >= 40}
              onClick={() => setGroups((current) => [...current, itemGroup()])}
            >
              <Plus aria-hidden />
              Add another item
            </Button>
            {errors.lines ? <p className="text-xs text-destructive">{errors.lines}</p> : null}
          </section>

          <section aria-labelledby="wastage-work-title" className="grid gap-4">
            <h3 id="wastage-work-title" className="text-sm font-semibold">
              Who stitches it
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="wastage-team" label="Jogadi team or one karigar" error={errors.assignee}>
                <AssigneePicker
                  id="wastage-team"
                  value={assignee}
                  onChange={setAssignee}
                  teams={teams.data ?? []}
                  people={people}
                  invalid={Boolean(errors.assignee)}
                  loading={teams.isLoading || karigars.isLoading}
                  teamsHref="/teams?kind=JOGADI"
                  aria-label="Jogadi team or karigar"
                />
                {team || person ? (
                  <p className="text-xs text-muted-foreground">
                    {team ? team.members.map((member) => member.name).join(", ") : "Working alone"}
                  </p>
                ) : null}
              </Field>
              <Field id="wastage-date" label="Date">
                <Input
                  id="wastage-date"
                  type="date"
                  max={todayISO()}
                  value={entryDate}
                  onChange={(event) => setEntryDate(event.target.value)}
                />
              </Field>
              <Field id="wastage-work" label="Work" error={errors.operation}>
                <SuggestInput
                  {...fieldProps("wastage-work", errors.operation)}
                  suggestions={WORK_SUGGESTIONS}
                  value={operation}
                  onChange={setOperation}
                  placeholder="e.g. Full stitching"
                  maxLength={60}
                />
              </Field>
              <Field
                id="wastage-rate"
                label="Rate per piece"
                error={errors.rate}
                description="Optional. Leave blank if not fixed yet."
              >
                <InputGroup>
                  <InputGroupAddon>
                    <InputGroupText>Rs</InputGroupText>
                  </InputGroupAddon>
                  <InputGroupInput
                    {...fieldProps("wastage-rate", errors.rate)}
                    inputMode="decimal"
                    placeholder="e.g. 12.50"
                    className="text-right tabular-nums"
                    value={rate}
                    onChange={(event) => setRate(event.target.value)}
                  />
                </InputGroup>
              </Field>
            </div>
            <Field id="wastage-notes" label="Notes" description="Optional">
              <Textarea
                id="wastage-notes"
                rows={2}
                maxLength={500}
                placeholder="e.g. Made from the black and blue leftovers"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </Field>
          </section>

          <DialogFooter className="items-center sm:justify-between">
            <p className="text-[13px] text-muted-foreground" aria-live="polite">
              {total > 0 ? (
                <>
                  <strong className="text-foreground tabular-nums">{pieces(total)}</strong> of {items}{" "}
                  {items === 1 ? "item" : "items"} to make
                </>
              ) : null}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={make.isPending}>
                {make.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Recycle aria-hidden />}
                Make items
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
