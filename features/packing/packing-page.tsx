"use client";

import { useSearchParams } from "next/navigation";
import {
  BadgeIndianRupee,
  Boxes,
  Eraser,
  Loader2,
  Package,
  PackageCheck,
  Timer,
  Trash2,
  Users,
  Wallet,
  Wand2,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";

import { DeleteDialog } from "@/components/corrections/delete-dialog";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { monthAt } from "@/lib/dates";
import { factoryDay } from "@/lib/dates";
import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { Field, fieldProps } from "@/components/form/field";
import { DetailSection, DetailStats } from "@/components/detail-list";
import { FormAlert } from "@/components/form/form-alert";
import { FormDialog, FormSection } from "@/components/form/form-dialog";
import { Page } from "@/components/page-header";
import { StatCard, StatCardSkeleton, StatGrid } from "@/components/stat-card";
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
import { RowMenuItems } from "@/components/row-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate, todayISO } from "@/features/fabric/lib/format";
import { useKarigarOptions } from "@/features/production/hooks/use-production";
import { moneyText } from "@/features/production/lib/format";
import { useSeason } from "@/features/seasons/season-context";
import { AssigneePicker, type Assignee } from "@/features/stitching/components/assignee-picker";
import { RateHistory, SetRateForm } from "@/features/stitching/components/set-rate-form";
import { useTeams } from "@/features/stitching/hooks/use-stitching";
import { pieces } from "@/features/stitching/lib/format";
import { NeedsSeason, useSeasonAction } from "@/features/seasons/season-gate";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import {
  packingNumber,
  usePack,
  usePackers,
  usePackingEntries,
  usePackingEntry,
  usePackingLines,
  usePackingQueue,
  usePackingSummary,
  useLastPackingRate,
  useDeletePacking,
  useSetPackingRate,
  type PackingEntryRow,
  type PackerRow,
  type PackingLineRow,
  type QueueLot,
} from "./packing.api";

const STATUS = {
  POSTED: { label: "Packed", tone: "success" },
  REVERSED: { label: "Deleted", tone: "danger" },
} as const;

const count = (text: string | undefined) => (text?.trim() ? Number(text) : 0);

/** The first day of this month in the user's calendar. */
const monthStart = () => monthAt().from;

function PackDialog({ defaultLotId, onOpenChange }: { defaultLotId: string; onOpenChange: (open: boolean) => void }) {
  const { data: user } = useCurrentUser();
  const showMoney = hasPermission(user, "costing.view");
  const queue = usePackingQueue();
  const teams = useTeams({ activeOnly: true, kind: "PACKING" });
  const karigars = useKarigarOptions(undefined, "PACKING");
  const pack = usePack();
  const [lotId, setLotId] = useState(defaultLotId);
  /** "team:<id>" for a packing team, "karigar:<id>" for one person packing alone. */
  const [packedBy, setPackedBy] = useState<Assignee>("");
  const teamId = packedBy.startsWith("team:") ? packedBy.slice("team:".length) : "";
  const packerId = packedBy.startsWith("karigar:") ? packedBy.slice("karigar:".length) : "";
  /** Packed without assigning pay: the pieces go to the godown, nobody earns packing pay. */
  const [noPay, setNoPay] = useState(false);
  const [rate, setRate] = useState("");
  const [rateTouched, setRateTouched] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // No rate is suggested (or sent) when nobody is paid.
  const lastRate = useLastPackingRate(lotId, teamId, showMoney && !noPay);

  const lot = queue.data?.lots.find((item) => item.lot.id === lotId);
  const team = teams.data?.find((item) => item.id === teamId);
  // Packers first, then everyone else.
  const people = [...(karigars.data ?? [])].sort(
    (a, b) =>
      Number(b.category === "PACKING_STAFF") - Number(a.category === "PACKING_STAFF") || a.name.localeCompare(b.name),
  );
  const packer = people.find((item) => item.id === packerId);
  const sizes = (lot?.sizes ?? []).filter((size) => size.waiting > 0);
  const total = sizes.reduce((sum, size) => sum + Math.max(0, count(quantities[size.size]) || 0), 0);
  const anyTyped = Object.values(quantities).some((value) => value.trim() !== "");
  // Until typed, the rate follows the one last used for this item (same team first).
  const shownRate = noPay ? "" : rateTouched ? rate : (lastRate.data ?? rate);
  const rateValue = shownRate.trim() === "" ? null : Number(shownRate);
  const members = team?.members.length ?? (packer ? 1 : 0);
  const payPaisa = rateValue !== null && Number.isFinite(rateValue) ? Math.round(rateValue * 100) * total : null;

  const submit = async () => {
    setFormError(null);

    const next: Record<string, string> = {};

    if (!lotId) next.lotId = "Choose a lot.";

    if (!noPay && !packedBy) next.teamId = "Choose the packing team or one person.";

    // Blank rate = pending: the pieces go to the godown now, the pay is posted when the rate is set.
    if (rateValue === null) {
      // Optional.
    } else if (!Number.isFinite(rateValue) || rateValue < 0) next.rate = "Enter a rate of 0 or more.";
    else if (Math.abs(Math.round(rateValue * 100) - rateValue * 100) > 1e-6) next.rate = "Use at most 2 decimals.";

    for (const size of sizes) {
      const value = count(quantities[size.size]);

      if (!Number.isInteger(value) || value < 0) next[size.size] = "Whole pieces only.";
      else if (value > size.waiting) next[size.size] = `Only ${size.waiting} waiting.`;
    }

    if (lotId && total === 0) next.lines = "Enter the pieces packed, or use Pack all waiting.";

    setErrors(next);

    if (Object.keys(next).length > 0) return;

    const sent = sizes.filter((size) => count(quantities[size.size]) > 0);

    try {
      const entry = await pack.mutateAsync({
        lotId,
        ...(noPay ? { payMode: "UNASSIGNED" as const } : teamId ? { teamId } : { packerId }),
        rate: noPay ? null : rateValue,
        packDate: date,
        notes: notes.trim() || null,
        lines: sent.map((size) => ({ sizeLabel: size.size, quantity: count(quantities[size.size]) })),
      });

      toast.success(
        entry.payMode === "UNASSIGNED"
          ? `${packingNumber(entry.number)}: ${pieces(entry.pieces)} packed with no packing pay. Sent to the godown.`
          : `${packingNumber(entry.number)}: ${pieces(entry.pieces)} packed by ${entry.packedBy.name}` +
              (entry.earning !== null ? `, earns ${moneyText(entry.earning)}.` : ". Sent to the godown."),
      );
      onOpenChange(false);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      const mapped = Object.fromEntries(
        Object.entries(apiError?.details ?? {}).map(([path, messages]) => {
          const line = /^lines\.(\d+)\./.exec(path);

          return [line ? (sent[Number(line[1])]?.size ?? path) : path, messages[0] ?? ""];
        }),
      );

      setErrors(mapped);
      setFormError(apiError?.message ?? "Could not record the packing.");
    }
  };

  return (
    <FormDialog
      title="Pack pieces"
      description="Good pieces from stitching, packed by size into the godown. Packing pay is per piece, split equally."
      onOpenChange={onOpenChange}
      onSubmit={() => void submit()}
      summary={
        total > 0 ? (
          <>
            <strong className="text-foreground tabular-nums">{pieces(total)}</strong> to pack
            {noPay ? ", no packing pay" : ""}
          </>
        ) : (
          "Nothing entered yet"
        )
      }
      actions={
        <>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={pack.isPending}>
            {pack.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Record packing
          </Button>
        </>
      }
    >
      {formError ? (
        <div>
          <FormAlert>{formError}</FormAlert>
        </div>
      ) : null}

      <FormSection step={1} title="Lot and date">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="pack-lot" label="Lot" error={errors.lotId} description={lot ? lot.lot.articleName : undefined}>
            <Select
              items={(queue.data?.lots ?? []).map((item) => ({ value: item.lot.id, label: item.lot.lotNumber }))}
              value={lotId || null}
              onValueChange={(value) => {
                setLotId(value ?? "");
                setQuantities({});
              }}
            >
              <SelectTrigger id="pack-lot" className="w-full" aria-invalid={errors.lotId ? true : undefined}>
                <SelectValue placeholder={queue.isLoading ? "Loading…" : "Choose a lot"} />
              </SelectTrigger>
              <SelectContent>
                {(queue.data?.lots ?? []).map((item) => (
                  <SelectItem
                    key={item.lot.id}
                    value={item.lot.id}
                    description={
                      <>
                        {item.lot.articleName} · {pieces(item.waiting)} to pack
                      </>
                    }
                  >
                    {item.lot.lotNumber}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {queue.data?.lots.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nothing is waiting. Receive good pieces from stitching first.</p>
            ) : null}
          </Field>
          <Field id="pack-date" label="Date">
            <DateField id="pack-date" max={todayISO()} value={date} onChange={(value) => setDate(value)} />
          </Field>
        </div>
      </FormSection>

      <FormSection
        step={2}
        title="Who packed"
        hint="A packing team or one person. A team's pay is split equally between its members."
      >
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border bg-surface-subtle/60 px-3 py-2.5 text-[13px]">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-primary"
            checked={noPay}
            onChange={(event) => {
              setNoPay(event.target.checked);
              // Whoever and whatever rate was chosen no longer applies.
              setPackedBy("");
              setRate("");
              setRateTouched(false);
              setErrors({});
            }}
          />
          <span>
            <span className="font-medium">Pack without assigning pay</span>
            <span className="block text-xs text-muted-foreground">
              The pieces go to the godown; nobody earns packing pay for them.
            </span>
          </span>
        </label>
        {noPay ? null : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="pack-team" label="Packed by" error={errors.teamId}>
              <AssigneePicker
                id="pack-team"
                value={packedBy}
                onChange={setPackedBy}
                teams={teams.data ?? []}
                people={people}
                invalid={Boolean(errors.teamId)}
                loading={teams.isLoading || karigars.isLoading}
                teamsHref="/teams?kind=PACKING"
                personLabel="Person"
              />
            </Field>
            <Field
              id="pack-rate"
              label="Rate per piece"
              error={errors.rate}
              description={
                !rateTouched && lastRate.data
                  ? "Last rate used for this item"
                  : "Optional. Leave blank if not fixed yet, and set it later from the entry."
              }
            >
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>Rs</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  {...fieldProps("pack-rate", errors.rate)}
                  inputMode="decimal"
                  placeholder="e.g. 2.50"
                  className="text-right tabular-nums"
                  value={shownRate}
                  onChange={(event) => {
                    setRateTouched(true);
                    setRate(event.target.value);
                  }}
                />
              </InputGroup>
            </Field>
          </div>
        )}
        {team ? (
          <div className="flex flex-wrap items-center gap-1.5 text-[13px]" aria-label="Team members">
            <span className="text-xs text-muted-foreground">Paid to</span>
            {team.members.map((member) => (
              <span key={member.karigarId} className="rounded-full border bg-card px-2 py-0.5 text-xs">
                {member.name}
              </span>
            ))}
          </div>
        ) : null}
      </FormSection>

      <FormSection
        step={3}
        title="Pieces"
        hint={lot ? `${pieces(lot.waiting)} of ${lot.lot.lotNumber} waiting to pack, all colours together` : undefined}
        aside={
          lotId && sizes.length > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setQuantities(anyTyped ? {} : Object.fromEntries(sizes.map((size) => [size.size, String(size.waiting)])))
              }
            >
              {anyTyped ? <Eraser aria-hidden /> : <Wand2 aria-hidden />}
              {anyTyped ? "Clear" : "Pack all waiting"}
            </Button>
          ) : undefined
        }
      >
        {!lotId ? (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-[13px] text-muted-foreground">
            Choose a lot above to see its sizes.
          </p>
        ) : queue.isLoading ? (
          <Skeleton className="h-28" />
        ) : sizes.length === 0 ? (
          <p className="rounded-md bg-muted px-3 py-2 text-[13px] text-muted-foreground">
            Every good piece of this lot has been packed.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-[13px]">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Size</th>
                  <th className="px-3 py-2 text-right font-medium">Waiting</th>
                  <th className="w-32 px-3 py-2 text-right font-medium">Packed now</th>
                  <th className="px-3 py-2 text-right font-medium">Left</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {sizes.map((size) => {
                  const left = size.waiting - (count(quantities[size.size]) || 0);

                  return (
                    <tr key={size.size} className="align-top">
                      <td className="px-3 py-2 font-medium">
                        {size.size}
                        {errors[size.size] ? (
                          <p className="mt-0.5 font-normal text-destructive">{errors[size.size]}</p>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{size.waiting}</td>
                      <td className="px-3 py-1.5">
                        <Input
                          aria-label={`Packed now, size ${size.size}`}
                          aria-invalid={errors[size.size] ? true : undefined}
                          inputMode="numeric"
                          placeholder="0"
                          className="h-8 text-right tabular-nums"
                          value={quantities[size.size] ?? ""}
                          onChange={(e) => setQuantities((current) => ({ ...current, [size.size]: e.target.value }))}
                        />
                      </td>
                      <td
                        className={cn(
                          "px-3 py-2 text-right tabular-nums",
                          left < 0 ? "font-semibold text-destructive" : left === 0 ? "text-muted-foreground" : "",
                        )}
                      >
                        {left}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {errors.lines ? <p className="text-xs text-destructive">{errors.lines}</p> : null}

        {/* What this entry pays: the total, and roughly each member's equal share. */}
        {(team || packer) && total > 0 && payPaisa !== null ? (
          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg border border-success/30 bg-success-soft px-4 py-3">
            <span className="text-[13px]">
              <span className="text-xs text-muted-foreground">Packing pay · </span>
              {pieces(total)} × {moneyText(rateValue!)}
              {members > 1 ? ` · about ${moneyText(Math.floor(payPaisa / members) / 100)} each × ${members}` : ""}
            </span>
            <strong className="text-base text-success tabular-nums">{moneyText(payPaisa / 100)}</strong>
          </div>
        ) : null}
      </FormSection>

      <Field id="pack-notes" label="Notes" description="Optional">
        <Textarea
          id="pack-notes"
          rows={2}
          maxLength={500}
          placeholder="e.g. Packed in 3 cartons"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>
    </FormDialog>
  );
}

function EntryDialog({
  id,
  start,
  canReverse,
  onOpenChange,
}: {
  id: string;
  /** Opened from a row menu straight into setting the rate or deleting. */
  start?: "rate" | "delete";
  canReverse: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: user } = useCurrentUser();
  const season = useSeason();
  const entry = usePackingEntry(id, season?.archive ? season.season?.id : undefined);
  const remove = useDeletePacking();
  const queryClient = useQueryClient();
  const setRate = useSetPackingRate();
  const [rating, setRating] = useState(start === "rate");
  const canRate = hasPermission(user, "rates.manage") && hasPermission(user, "costing.view");
  const [deleting, setDeleting] = useState(start === "delete");
  const data = entry.data;

  if (deleting && data) {
    const number = packingNumber(data.number);

    return (
      <DeleteDialog
        kind="packing-entry"
        id={id}
        title={`Delete packing ${number}?`}
        confirmLabel="Delete entry"
        onOpenChange={(open) => (open ? undefined : setDeleting(false))}
        onDelete={async (reason, season) => {
          await remove.mutateAsync({ id, reason, ...season });
          toast.success(`${number} deleted. Its pieces wait to be packed again.`);
          onOpenChange(false);
        }}
        onUndone={(count) => {
          toast.success(`${number} and ${count - 1} linked entries deleted.`);
          void queryClient.invalidateQueries();
          onOpenChange(false);
        }}
      />
    );
  }

  const showMoney = hasPermission(user, "costing.view");
  const rateable = canRate && data?.status === "POSTED" && data.payMode === "ASSIGNED";

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle>{data ? `${packingNumber(data.number)} · ${data.lot.articleName}` : "Packing entry"}</DialogTitle>
            {data ? <StatusChip tone={STATUS[data.status].tone}>{STATUS[data.status].label}</StatusChip> : null}
          </div>
          <DialogDescription>
            {data
              ? `${formatDate(data.date)} · lot ${data.lot.lotNumber} · packed by ${data.packedBy.name}`
              : "Loading the entry…"}
          </DialogDescription>
        </DialogHeader>
        {entry.isLoading || !data ? (
          <Skeleton className="h-48" />
        ) : (
          <div className="grid gap-5 text-[13px]">
            {data.reversal ? (
              <FormAlert>
                Deleted {formatDate(factoryDay(data.reversal.at))} by {data.reversal.by}: {data.reversal.reason}
              </FormAlert>
            ) : null}

            <DetailStats
              items={[
                { label: "Pieces packed", value: data.pieces.toLocaleString("en-IN") },
                {
                  label: "Rate per piece",
                  value:
                    data.payMode === "UNASSIGNED" ? (
                      "No packing pay"
                    ) : data.ratePending ? (
                      <StatusChip tone="warning">Pending</StatusChip>
                    ) : data.rate === null ? (
                      "—"
                    ) : (
                      moneyText(data.rate)
                    ),
                },
                ...(showMoney
                  ? [
                      {
                        label: "Earned",
                        value: data.earning === null ? "—" : moneyText(data.earning),
                        ...(data.status === "REVERSED" ? { tone: "muted" as const } : {}),
                      },
                    ]
                  : []),
              ]}
            />

            <DetailSection title="Pieces by size">
              <div className="overflow-hidden rounded-lg border">
                <table className="w-full">
                  <thead className="bg-muted/40 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 text-left font-medium">Size</th>
                      <th className="px-4 py-2 text-right font-medium">Pieces</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y border-t">
                    {data.lines.map((line) => (
                      <tr key={line.sizeLabel}>
                        <td className="px-4 py-2 font-medium">Size {line.sizeLabel}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{line.quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                  {data.lines.length > 1 ? (
                    <tfoot className="border-t bg-muted/30 font-semibold">
                      <tr>
                        <td className="px-4 py-2">Total</td>
                        <td className="px-4 py-2 text-right tabular-nums">{data.pieces}</td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            </DetailSection>

            {data.members.length > 0 ? (
              <DetailSection title="Team when packed · split equally">
                <ul className="divide-y rounded-lg border">
                  {data.members.map((member) => (
                    <li key={member.karigarId} className="flex justify-between gap-4 px-4 py-2">
                      <span>{member.name}</span>
                      <span className="font-medium tabular-nums">
                        {member.earning === null ? "" : moneyText(member.earning)}
                      </span>
                    </li>
                  ))}
                </ul>
              </DetailSection>
            ) : null}

            {rating || rateable || (data.rateChanges && data.rateChanges.length > 0) ? (
              <DetailSection
                title="Rate"
                action={
                  rateable && !rating ? (
                    <Button
                      type="button"
                      size="sm"
                      variant={data.ratePending ? "default" : "outline"}
                      onClick={() => setRating(true)}
                    >
                      <BadgeIndianRupee aria-hidden />
                      {data.ratePending ? "Set rate" : "Change rate"}
                    </Button>
                  ) : undefined
                }
              >
                {rating ? (
                  <SetRateForm
                    current={data.rate}
                    paidPieces={data.pieces}
                    onSave={async (input) => {
                      await setRate.mutateAsync({ id, ...input });
                      toast.success(`${packingNumber(data.number)}: rate saved at ${moneyText(input.rate)} a piece.`);
                    }}
                    onDone={() => setRating(false)}
                  />
                ) : data.rateChanges && data.rateChanges.length > 0 ? (
                  <RateHistory changes={data.rateChanges} />
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {data.ratePending
                      ? "No rate yet, so nothing is paid for these pieces."
                      : "The rate has not been changed since packing."}
                  </p>
                )}
              </DetailSection>
            ) : null}

            {data.notes ? (
              <DetailSection title="Notes">
                <p className="whitespace-pre-line">{data.notes}</p>
              </DetailSection>
            ) : null}
            <p className="text-xs text-muted-foreground">Recorded by {data.createdBy}</p>
          </div>
        )}
        <DialogFooter className="sm:justify-between">
          {canReverse && data?.status === "POSTED" ? (
            <Button type="button" variant="outline" className="text-destructive" onClick={() => setDeleting(true)}>
              <Trash2 aria-hidden />
              {season?.archive ? "Correct in current season…" : "Delete…"}
            </Button>
          ) : (
            <span />
          )}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SizeChips({ sizes }: { sizes: { size: string; count: number }[] }) {
  const shown = sizes.filter((size) => size.count > 0);

  if (shown.length === 0) return <span className="text-muted-foreground">—</span>;

  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((size) => (
        <span key={size.size} className="rounded-md bg-muted px-1.5 py-0.5 text-xs tabular-nums">
          <span className="font-medium">{size.size}</span> {size.count}
        </span>
      ))}
    </div>
  );
}

function queueColumns(canPack: boolean, onPack: (lotId: string) => void): DataColumn<QueueLot>[] {
  return [
    {
      id: "lot",
      header: "Lot",
      sortable: true,
      hideable: false,
      filter: { type: "text", placeholder: "Lot contains…" },
      skeleton: { sub: true, width: "w-24" },
      cell: (row) => <span className="font-mono font-medium">{row.lot.lotNumber}</span>,
    },
    {
      id: "item",
      header: "Item / design",
      sortable: true,
      filter: { type: "text", placeholder: "Item or code contains…" },
      skeleton: { sub: true, width: "w-28" },
      cell: (row) => (
        <>
          <p className="font-medium">{row.lot.articleName}</p>
          <p className="text-xs text-muted-foreground">{row.lot.articleCode}</p>
        </>
      ),
    },
    {
      id: "sizes",
      header: "Waiting by size",
      filter: { type: "text", placeholder: "Size, e.g. M" },
      skeleton: { width: "w-32" },
      cell: (row) => (
        <SizeChips
          sizes={row.sizes.map((size) => ({
            size: size.size,
            count: size.waiting,
          }))}
        />
      ),
    },
    {
      id: "good",
      header: "Good",
      align: "right",
      sortable: true,
      filter: { type: "number" },
      skeleton: { width: "w-10" },
      cell: (row) => <span className="tabular-nums">{row.good.toLocaleString("en-IN")}</span>,
    },
    {
      id: "packed",
      header: "Packed",
      align: "right",
      sortable: true,
      filter: { type: "number" },
      skeleton: { width: "w-10" },
      cell: (row) => <span className="text-muted-foreground tabular-nums">{row.packed.toLocaleString("en-IN")}</span>,
    },
    {
      id: "waiting",
      header: "To pack",
      align: "right",
      sortable: true,
      filter: { type: "number" },
      skeleton: { width: "w-10" },
      cell: (row) => <span className="font-semibold tabular-nums">{row.waiting.toLocaleString("en-IN")}</span>,
    },
    ...(canPack
      ? [
          {
            id: "action",
            header: "Pack",
            headerHidden: true,
            hideable: false,
            align: "right" as const,
            className: "w-20",
            skeleton: { width: "w-12" },
            cell: (row: QueueLot) => (
              <Button size="sm" variant="outline" onClick={() => onPack(row.lot.id)}>
                Pack
              </Button>
            ),
          },
        ]
      : []),
  ];
}

function Queue({ canPack, onPack }: { canPack: boolean; onPack: (lotId: string) => void }) {
  const columns = useMemo(() => queueColumns(canPack, onPack), [canPack, onPack]);
  const table = useDataTableState(columns);
  // Search, filters and sort run on the server, so the list and its export always agree.
  const queue = usePackingQueue({ ...table.params, page: table.page, pageSize: table.pageSize });

  return (
    <DataTable
      id="packing-queue"
      columns={columns}
      rows={queue.data?.lots}
      rowId={(row) => row.lot.id}
      total={queue.data?.total}
      state={table}
      isFetching={queue.isFetching}
      isPlaceholderData={queue.isPlaceholderData}
      error={queue.error}
      onRetry={() => void queue.refetch()}
      searchLabel="Search lots to pack"
      searchPlaceholder="Search lot, item or size…"
      exportPath="/packing/queue/export"
      isEmpty={queue.data?.total === 0 && Object.keys(table.params).length === 0}
      empty={{
        icon: PackageCheck,
        title: "Nothing waiting to pack",
        description: "Good pieces received from stitching appear here by size, ready to pack.",
      }}
    />
  );
}

function entryColumns(showMoney: boolean): DataColumn<PackingEntryRow>[] {
  return [
    {
      id: "date",
      header: "Date",
      sortable: true,
      filter: { type: "date" },
      season: true,
      skeleton: { width: "w-20" },
      cell: (row) => (
        <>
          <p className="whitespace-nowrap">{formatDate(row.date)}</p>
          <p className="font-mono text-xs text-muted-foreground">{packingNumber(row.number)}</p>
        </>
      ),
    },
    {
      id: "lot",
      header: "Lot · item",
      sortable: true,
      hideable: false,
      filter: { type: "text", placeholder: "Lot or item contains…" },
      skeleton: { sub: true, width: "w-28" },
      cell: (row) => (
        <>
          <p className="font-medium">{row.lot.lotNumber}</p>
          <p className="text-xs text-muted-foreground">{row.lot.articleName}</p>
        </>
      ),
    },
    {
      id: "packer",
      header: "Packed by",
      sortable: true,
      filter: { type: "text", placeholder: "Name contains…" },
      skeleton: { width: "w-24" },
      cell: (row) => row.packedBy.name,
    },
    {
      id: "sizes",
      header: "Sizes",
      className: "hidden md:table-cell",
      skeleton: { width: "w-28" },
      cell: (row) => <span className="text-muted-foreground">{row.sizes}</span>,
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
    ...(showMoney
      ? [
          {
            id: "earning",
            header: "Pay",
            align: "right" as const,
            skeleton: { width: "w-16" },
            cell: (row: PackingEntryRow) => (
              <>
                <p className={cn("font-semibold tabular-nums", row.status === "POSTED" && "text-success")}>
                  {moneyText(row.earning)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {row.ratePending && row.status === "POSTED" ? (
                    <span className="font-medium text-warning">Rate pending</span>
                  ) : row.rate === null ? (
                    ""
                  ) : (
                    `${moneyText(row.rate)} / pc`
                  )}
                </p>
              </>
            ),
          },
        ]
      : []),
    {
      id: "status",
      header: "Status",
      sortable: true,
      filter: {
        type: "enum",
        options: [
          { value: "POSTED", label: "Packed" },
          { value: "REVERSED", label: "Deleted" },
        ],
      },
      skeleton: { width: "w-16" },
      cell: (row) => <StatusChip tone={STATUS[row.status].tone}>{STATUS[row.status].label}</StatusChip>,
    },
  ];
}

// The questions people open the entries with, one tap each.
const ENTRY_VIEWS = [
  { value: "all" as const, label: "All" },
  { value: "POSTED" as const, label: "Packed" },
  { value: "rate" as const, label: "Rate pending" },
  { value: "REVERSED" as const, label: "Deleted" },
];

function EntriesTable({
  showMoney,
  canPack,
  onOpen,
}: {
  showMoney: boolean;
  canPack: boolean;
  onOpen: (id: string, start?: "rate" | "delete") => void;
}) {
  const { data: user } = useCurrentUser();
  const archive = Boolean(useSeason()?.archive);
  const canRate = showMoney && hasPermission(user, "rates.manage");
  const columns = entryColumns(showMoney);
  const table = useDataTableState(columns, ["teamId", "ratePending"]);
  const ratePendingOnly = table.filters.ratePending === "1";
  const teams = useTeams({ kind: "PACKING", enabled: Boolean(table.filters.teamId) });
  const team = teams.data?.find((item) => item.id === table.filters.teamId);
  const entries = usePackingEntries({
    ...table.params,
    page: table.page,
    pageSize: table.pageSize,
  });

  return (
    <div className="grid gap-2">
      <DataTable
        id="packing-entries"
        columns={columns}
        rows={entries.data?.entries}
        rowId={(row) => row.id}
        total={entries.data?.total}
        state={table}
        isFetching={entries.isFetching}
        isPlaceholderData={entries.isPlaceholderData}
        error={entries.error}
        onRetry={() => void entries.refetch()}
        searchLabel="Search packing"
        searchPlaceholder="Search lot, item, team, PK-no…"
        isEmpty={Object.keys(table.params).length === 0}
        empty={{
          icon: Package,
          title: "No packing yet",
          description: "Every packing entry appears here.",
        }}
        exportPath="/packing/entries/export"
        extraFilters={[
          ...(table.filters.teamId
            ? [{ label: "Team", value: team?.name ?? "…", onClear: () => table.setFilters({ teamId: "" }) }]
            : []),
          ...(ratePendingOnly
            ? [{ label: "Rate", value: "Pending", onClear: () => table.setFilters({ ratePending: "" }) }]
            : []),
        ]}
        toolbarStart={
          <SegmentedControl
            aria-label="Show"
            value={ratePendingOnly ? "rate" : (ENTRY_VIEWS.find((item) => item.value === table.filters.status)?.value ?? "all")}
            options={ENTRY_VIEWS.filter((item) => showMoney || item.value !== "rate")}
            onValueChange={(next) =>
              table.setFilters({
                status: next === "all" || next === "rate" ? "" : next,
                ratePending: next === "rate" ? "1" : "",
              })
            }
          />
        }
        onRowClick={(row) => onOpen(row.id)}
        rowActions={(row) => {
          const live = row.status === "POSTED";

          return (
            <RowMenuItems
              items={[
                { group: "open", label: `View ${packingNumber(row.number)}`, onSelect: () => onOpen(row.id) },
                {
                  group: "goto",
                  label: `${row.lot.lotNumber} in the godown`,
                  icon: Boxes,
                  href: `/godown?q=${encodeURIComponent(row.lot.articleName)}`,
                },
                {
                  group: "workflow",
                  label: row.ratePending ? "Set rate" : "Change rate",
                  icon: BadgeIndianRupee,
                  onSelect: () => onOpen(row.id, "rate"),
                  hidden: archive || !live || !canRate || row.payMode !== "ASSIGNED",
                },
                {
                  group: "delete",
                  label: archive ? "Correct in current season" : "Delete entry",
                  onSelect: () => onOpen(row.id, "delete"),
                  hidden: !live || !canPack,
                },
              ]}
            />
          );
        }}
      />
    </div>
  );
}

const LINE_COLUMNS: DataColumn<PackingLineRow>[] = [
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
    id: "packer",
    header: "Packed by",
    sortable: true,
    filter: { type: "text", placeholder: "Name contains…" },
    skeleton: { width: "w-24" },
    cell: (row) => <span className="font-medium">{row.packedBy.name}</span>,
  },
  {
    id: "item",
    header: "Item",
    sortable: true,
    filter: { type: "text", placeholder: "Item contains…" },
    skeleton: { sub: true, width: "w-24" },
    cell: (row) => (
      <>
        <p>{row.articleName}</p>
        <p className="text-xs text-muted-foreground">
          {row.lot.lotNumber} · {packingNumber(row.entry.number)}
        </p>
      </>
    ),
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
    id: "quantity",
    header: "Pieces",
    align: "right",
    sortable: true,
    filter: { type: "number" },
    skeleton: { width: "w-10" },
    cell: (row) => <span className="font-medium tabular-nums">{row.quantity}</span>,
  },
];

function LinesTable() {
  const table = useDataTableState(LINE_COLUMNS);
  const lines = usePackingLines({
    ...table.params,
    page: table.page,
    pageSize: table.pageSize,
  });

  return (
    <div className="grid gap-2">
      <DataTable
        id="packing-lines"
        columns={LINE_COLUMNS}
        rows={lines.data?.lines}
        rowId={(row) => row.id}
        total={lines.data?.total}
        state={table}
        isFetching={lines.isFetching}
        isPlaceholderData={lines.isPlaceholderData}
        error={lines.error}
        onRetry={() => void lines.refetch()}
        searchLabel="Search packed sizes"
        searchPlaceholder="Search team, lot, item or size…"
        isEmpty={Object.keys(table.params).length === 0}
        empty={{ icon: Boxes, title: "No pieces packed yet" }}
        exportPath="/packing/lines/export"
      />
    </div>
  );
}

const PERIODS = [
  { value: "today", label: "Today" },
  { value: "month", label: "This month" },
  { value: "all", label: "All time" },
  { value: "custom", label: "Custom dates" },
] as const;

type Period = (typeof PERIODS)[number]["value"];

function periodRange(period: Period): { from: string; to: string } {
  if (period === "today") return { from: todayISO(), to: todayISO() };
  if (period === "month") return { from: monthStart(), to: todayISO() };
  return { from: "", to: "" };
}

function staffColumns(showMoney: boolean): DataColumn<PackerRow>[] {
  return [
    {
      id: "packer",
      header: "Packed by",
      sortable: true,
      hideable: false,
      filter: { type: "text", placeholder: "Name contains…" },
      skeleton: { sub: true, width: "w-28" },
      cell: (row) => (
        <>
          {row.kind === "TEAM" ? (
            <Link
              href={`/packing?tab=entries&teamId=${row.id}`}
              className="font-medium hover:underline"
              onClick={(event) => event.stopPropagation()}
            >
              {row.name}
            </Link>
          ) : (
            <Link
              href={`/karigar/payments?person=${row.id}`}
              className="font-medium hover:underline"
              onClick={(event) => event.stopPropagation()}
            >
              {row.name}
            </Link>
          )}
          <p className="max-w-56 truncate text-xs text-muted-foreground" title={row.members ?? undefined}>
            {row.code}
            {row.members ? ` · ${row.members}` : ""}
          </p>
        </>
      ),
    },
    {
      id: "items",
      header: "Items packed",
      filter: { type: "text", placeholder: "Item contains…" },
      skeleton: { width: "w-32" },
      cell: (row) => <span className="text-muted-foreground">{row.items}</span>,
    },
    {
      id: "entries",
      header: "Entries",
      align: "right",
      sortable: true,
      filter: { type: "number" },
      skeleton: { width: "w-8" },
      cell: (row) => <span className="tabular-nums">{row.entries}</span>,
    },
    {
      id: "lots",
      header: "Lots",
      align: "right",
      sortable: true,
      filter: { type: "number" },
      skeleton: { width: "w-8" },
      cell: (row) => <span className="tabular-nums">{row.lots}</span>,
    },
    {
      id: "pieces",
      header: "Pieces",
      align: "right",
      sortable: true,
      filter: { type: "number" },
      skeleton: { width: "w-10" },
      cell: (row) => <span className="font-semibold tabular-nums">{row.pieces.toLocaleString("en-IN")}</span>,
    },
    ...(showMoney
      ? [
          {
            id: "earned",
            header: "Pay earned",
            align: "right" as const,
            sortable: true,
            filter: { type: "number" as const, unit: "Rs" },
            skeleton: { width: "w-16" },
            cell: (row: PackerRow) => (
              <span className="font-semibold text-success tabular-nums">{moneyText(row.earned)}</span>
            ),
          },
        ]
      : []),
    {
      id: "lastDate",
      header: "Dates",
      sortable: true,
      filter: { type: "date" },
      skeleton: { width: "w-24" },
      cell: (row) => (
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          {row.firstDate === row.lastDate
            ? formatDate(row.firstDate)
            : `${formatDate(row.firstDate)} – ${formatDate(row.lastDate)}`}
        </span>
      ),
    },
  ];
}

function StaffTable({ showMoney }: { showMoney: boolean }) {
  const season = useSeason();
  const archive = Boolean(season?.archive && season.range && season.season);
  const columns = useMemo(() => staffColumns(showMoney), [showMoney]);
  const table = useDataTableState(columns, ["period", "from", "to"]);
  const period: Period = PERIODS.some((item) => item.value === table.filters.period)
    ? (table.filters.period as Period)
    : "month";
  const range = archive ? season!.range! :
    period === "custom" ? { from: table.filters.from ?? "", to: table.filters.to ?? "" } : periodRange(period);
  // The server adds up each packer's work in the period, then searches, filters and sorts.
  const columnParams = Object.fromEntries(
    Object.entries(table.params).filter(([key]) => !["period", "from", "to"].includes(key)),
  );
  const params = { ...columnParams, dateFrom: range.from || undefined, dateTo: range.to || undefined,
    ...(archive ? { seasonId: season!.season!.id } : {}) };
  const staff = usePackers({ ...params, page: table.page, pageSize: table.pageSize });

  return (
    <DataTable
      id="packing-staff"
      columns={columns}
      rows={staff.data?.staff}
      rowId={(row) => row.id}
      total={staff.data?.total}
      state={table}
      isFetching={staff.isFetching}
      isPlaceholderData={staff.isPlaceholderData}
      error={staff.error}
      onRetry={() => void staff.refetch()}
      searchLabel="Search teams"
      searchPlaceholder="Search team, member or item…"
      exportPath="/packing/staff/export"
      exportParams={params}
      isEmpty={staff.data?.total === 0 && period === "all" && Object.keys(columnParams).length === 0}
      empty={{
        icon: Users,
        title: "No packing yet",
        description: "Each packing team's pieces and pay appear here.",
      }}
      toolbarStart={
        <div className="flex flex-wrap items-center gap-2">
          {archive ? <span className="text-sm text-muted-foreground">Selected season</span> : <Select
            items={PERIODS.map((item) => ({
              value: item.value,
              label: item.label,
            }))}
            value={period}
            onValueChange={(next) => table.setFilters({ period: next === "month" ? "" : (next ?? "") })}
          >
            <SelectTrigger aria-label="Period" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIODS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>}
          {!archive && period === "custom" ? (
            <>
              <DateField
                aria-label="From"
                className="w-38"
                value={range.from}
                max={range.to || todayISO()}
                onChange={(value) => table.setFilters({ from: value })}
              />
              <DateField
                aria-label="To"
                className="w-38"
                value={range.to}
                min={range.from}
                max={todayISO()}
                onChange={(value) => table.setFilters({ to: value })}
              />
            </>
          ) : null}
        </div>
      }
    />
  );
}

const TABS = ["queue", "entries", "staff", "sizes"] as const;

export function PackingPage() {
  const { data: user } = useCurrentUser();
  const season = useSeason();
  const archive = Boolean(season?.archive);
  const { filters, resetTo: setFilters } = useUrlFilters(["tab"]);
  const requestedTab = (TABS as readonly string[]).includes(filters.tab ?? "") ? filters.tab! : "queue";
  const tab = archive && requestedTab === "queue" ? "entries" : requestedTab;
  const summary = usePackingSummary();
  const [packing, setPacking] = useState<{ lotId: string; key: number } | null>(null);
  // /packing?entry=<id> opens that entry (links from delete previews).
  const entryParam = useSearchParams().get("entry");
  const [open, setOpen] = useState<{ id: string; start?: "rate" | "delete" } | null>(
    entryParam ? { id: entryParam } : null,
  );
  const canPack = hasPermission(user, "packing.manage");
  const seasonAction = useSeasonAction();
  const showMoney = hasPermission(user, "costing.view");
  const data = summary.data;

  return (
    <RequirePermission permission="packing.view" title="Packing">
      <Page
        title="Packing"
        description="Good pieces from stitching wait here by size. A packing team packs them into the godown and is paid per piece, split equally."
        actions={
          canPack ? (
            <NeedsSeason>
              <Button onClick={() => setPacking({ lotId: "", key: Date.now() })}>
                <Package aria-hidden />
                Pack pieces
              </Button>
            </NeedsSeason>
          ) : null
        }
      >
        <div className="grid gap-4">
          {!archive ? <StatGrid>
            {data ? (
              <>
                <StatCard
                  label="Waiting to pack"
                  icon={Timer}
                  value={data.waiting.toLocaleString("en-IN")}
                  context="Good pieces from stitching"
                  tone={data.waiting > 0 ? "warning" : "default"}
                  onClick={() => setFilters({ tab: "" })}
                />
                <StatCard
                  label="Packed today"
                  icon={PackageCheck}
                  value={data.packedToday.toLocaleString("en-IN")}
                  context={`${data.entriesToday} ${data.entriesToday === 1 ? "entry" : "entries"} · ${data.packersToday} ${data.packersToday === 1 ? "team" : "teams"}`}
                />
                <StatCard
                  label="Packed this month"
                  icon={Package}
                  value={data.packedThisMonth.toLocaleString("en-IN")}
                  context={`${data.packedTotal.toLocaleString("en-IN")} packed in all`}
                  onClick={() => setFilters({ tab: "staff" })}
                />
                {data.earningThisMonth !== null ? (
                  <StatCard
                    label="Packing pay this month"
                    icon={Wallet}
                    value={moneyText(data.earningThisMonth)}
                    context="Paid per piece packed"
                    tone="success"
                    href="/karigar/payments"
                  />
                ) : (
                  <StatCard label="Entries today" value={String(data.entriesToday)} />
                )}
              </>
            ) : (
              Array.from({ length: 4 }, (_, index) => <StatCardSkeleton key={index} />)
            )}
          </StatGrid> : <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">Showing packing activity for this season. The current packing queue is available in the current season.</p>}

          <Tabs value={tab} onValueChange={(value) => setFilters({ tab: value === "queue" ? "" : String(value) })}>
            <TabsList>
              {!archive ? <TabsTrigger value="queue">To pack</TabsTrigger> : null}
              <TabsTrigger value="entries">Packing entries</TabsTrigger>
              <TabsTrigger value="staff">By team</TabsTrigger>
              <TabsTrigger value="sizes">By item & size</TabsTrigger>
            </TabsList>
          </Tabs>

          {tab === "queue" ? (
            <Queue canPack={canPack} onPack={(lotId) => seasonAction(() => setPacking({ lotId, key: Date.now() }))} />
          ) : tab === "entries" ? (
            <EntriesTable showMoney={showMoney} canPack={canPack} onOpen={(id, start) => setOpen({ id, start })} />
          ) : tab === "staff" ? (
            <StaffTable showMoney={showMoney} />
          ) : (
            <LinesTable />
          )}
        </div>
        {packing ? (
          <PackDialog
            key={packing.key}
            defaultLotId={packing.lotId}
            onOpenChange={(value) => (value ? undefined : setPacking(null))}
          />
        ) : null}
        {open ? (
          <EntryDialog
            key={`${open.id}:${open.start ?? ""}`}
            id={open.id}
            start={open.start}
            canReverse={canPack}
            onOpenChange={(value) => (value ? undefined : setOpen(null))}
          />
        ) : null}
      </Page>
    </RequirePermission>
  );
}
