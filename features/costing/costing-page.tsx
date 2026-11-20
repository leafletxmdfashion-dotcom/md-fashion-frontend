"use client";

import { Calculator, Layers, Loader2, Lock, PackageCheck, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { ListPagination } from "@/components/list-pagination";
import { Page } from "@/components/page-header";
import { SearchInput } from "@/components/search-input";
import { StatCard, StatCardSkeleton } from "@/components/stat-card";
import { EmptyState, ErrorState } from "@/components/states";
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
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate, todayISO } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import {
  MANUAL_COST_KINDS,
  useAddCost,
  useCostLots,
  useCostSheet,
  useRemoveCost,
  type CostLine,
  type LotCostSummary,
  type ManualCostKind,
} from "./costing.api";

const MONEY = /^\d{1,8}(\.\d{1,2})?$/;

const STATUS_TABS = [
  { value: "", label: "In production" },
  { value: "COMPLETED", label: "Completed" },
] as const;

const STATUS_LABEL: Record<
  LotCostSummary["status"],
  { label: string; tone: "neutral" | "info" | "success" | "danger" }
> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  ACTIVE: { label: "In production", tone: "info" },
  COMPLETED: { label: "Completed", tone: "success" },
  CANCELLED: { label: "Cancelled", tone: "danger" },
};

const n = (value: number) => value.toLocaleString("en-IN");

/** "Rs 201.53 a piece", with whether that is final. */
function PerPiece({ lot }: { lot: LotCostSummary }) {
  if (lot.perPiece === null) return <span className="text-muted-foreground">Not available yet</span>;

  return (
    <span className="tabular-nums">
      {moneyText(lot.perPiece)}
      <span className="text-muted-foreground"> / pc</span>
    </span>
  );
}

function LotList({ selected, onSelect }: { selected: string; onSelect: (id: string) => void }) {
  const url = useUrlFilters(["q", "status", "lot"]);
  const lots = useCostLots({
    search: url.filters.q || undefined,
    status: url.filters.status || undefined,
    page: url.page,
    pageSize: url.pageSize,
  });

  return (
    <nav
      aria-label="Lots"
      className="flex flex-col gap-3 rounded-lg border bg-card p-2 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6.5rem)] lg:self-start"
    >
      <SegmentedControl
        aria-label="Lots to show"
        fill
        value={url.filters.status}
        onValueChange={(status) => url.setFilters({ status })}
        options={STATUS_TABS}
      />
      <SearchInput
        label="Search lots"
        placeholder="Lot number or item…"
        value={url.filters.q}
        onChange={(q) => url.setFilters({ q })}
      />
      {lots.isError ? (
        <ErrorState title="Could not load lots" error={lots.error} onRetry={() => void lots.refetch()} />
      ) : !lots.data ? (
        <div className="grid gap-1.5 px-1" aria-busy>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-12" />
          ))}
        </div>
      ) : lots.data.lots.length === 0 ? (
        <EmptyState
          icon={Layers}
          title={url.isFiltered ? "No lot matches" : "No lots yet"}
          description={url.isFiltered ? "Try another search." : "Lots appear here once cutting starts."}
        />
      ) : (
        <>
          <ul
            className={cn(
              "grid max-h-96 content-start gap-0.5 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1",
              lots.isPlaceholderData && "opacity-60",
            )}
          >
            {lots.data.lots.map((lot) => (
              <li key={lot.id}>
                <button
                  type="button"
                  aria-current={lot.id === selected || undefined}
                  className={cn(
                    "grid w-full gap-0.5 rounded-md px-3 py-2 text-left text-[13px] transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
                    lot.id === selected && "bg-primary-soft hover:bg-primary-soft",
                  )}
                  onClick={() => onSelect(lot.id)}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className={cn("truncate", lot.id === selected ? "font-semibold" : "font-medium")}>
                      {lot.lotNumber}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">{moneyText(lot.total)}</span>
                  </span>
                  <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="truncate">{lot.article.name}</span>
                    <PerPiece lot={lot} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {lots.data.total > url.pageSize ? (
            <ListPagination
              page={url.page}
              pageSize={url.pageSize}
              total={lots.data.total}
              onPageChange={url.setPage}
              onPageSizeChange={url.setPageSize}
            />
          ) : null}
        </>
      )}
    </nav>
  );
}

function Breakdown({ lot }: { lot: LotCostSummary }) {
  const total = Number(lot.total);
  const groups = lot.groups.filter((group) => Number(group.amount) !== 0);

  if (groups.length === 0) {
    return <p className="text-[13px] text-muted-foreground">No cost posted yet.</p>;
  }

  return (
    <ul className="grid gap-2.5" aria-label="Cost by kind">
      {groups.map((group) => {
        const share = total > 0 ? (Number(group.amount) / total) * 100 : 0;

        return (
          <li key={group.key} className="grid gap-1 text-[13px]">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">{group.label}</span>
              <span className="tabular-nums">
                {moneyText(group.amount)}
                <span className="ml-2 inline-block w-10 text-right text-xs text-muted-foreground">
                  {Math.round(share)}%
                </span>
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.max(0, Math.min(100, share))}%`, background: "var(--viz-seq)" }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function AddCostDialog({ lot, onOpenChange }: { lot: LotCostSummary; onOpenChange: (open: boolean) => void }) {
  const add = useAddCost();
  const [kind, setKind] = useState<ManualCostKind>("ACCESSORIES");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const spec = MANUAL_COST_KINDS.find((item) => item.value === kind)!;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const next: Record<string, string> = {};

    if (!MONEY.test(amount.trim()) || Number(amount) <= 0)
      next.amount = "Enter an amount above zero, up to 2 decimals.";

    if (note.trim().length < 3) next.note = "Say what it is for (at least 3 characters).";

    setErrors(next);

    if (Object.keys(next).length > 0) return;

    try {
      await add.mutateAsync({
        lotId: lot.id,
        kind,
        amount: Number(amount),
        entryDate: date,
        note: note.trim(),
        reference: reference.trim() || null,
      });
      toast.success(`${spec.label} of ${moneyText(amount)} added to ${lot.lotNumber}.`);
      onOpenChange(false);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;

      setErrors(
        Object.fromEntries(Object.entries(apiError?.details ?? {}).map(([key, value]) => [key, value[0] ?? ""])),
      );
      setFormError(apiError?.message ?? "Could not add the cost.");
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add cost · {lot.lotNumber}</DialogTitle>
          <DialogDescription>
            Fabric, cutting, stitching and packing are added automatically. Add only what they do not cover.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <Field id="cost-kind" label="What is it?" description={spec.hint}>
            <SegmentedControl
              id="cost-kind"
              aria-label="Kind of cost"
              fill
              value={kind}
              onValueChange={setKind}
              options={MANUAL_COST_KINDS.map(({ value, label }) => ({ value, label }))}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="cost-amount" label="Amount" error={errors.amount}>
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>Rs</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  {...fieldProps("cost-amount", errors.amount)}
                  inputMode="decimal"
                  placeholder="0.00"
                  className="text-right tabular-nums"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  autoFocus
                />
              </InputGroup>
            </Field>
            <Field id="cost-date" label="Date" error={errors.entryDate}>
              <Input
                id="cost-date"
                type="date"
                max={todayISO()}
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </Field>
          </div>
          <Field id="cost-note" label="What for" error={errors.note}>
            <Input
              {...fieldProps("cost-note", errors.note)}
              maxLength={300}
              placeholder="e.g. Zips and buttons for 1,500 pcs"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
          <Field id="cost-reference" label="Bill / voucher no." description="Optional" error={errors.reference}>
            <Input
              id="cost-reference"
              maxLength={60}
              value={reference}
              onChange={(event) => setReference(event.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={add.isPending}>
              {add.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Add cost
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemoveCost({ line, onDone }: { line: CostLine; onDone: () => void }) {
  const remove = useRemoveCost();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (reason.trim().length < 3) return setError("Give a reason (at least 3 characters).");

    try {
      await remove.mutateAsync({ id: line.id, reason: reason.trim() });
      toast.success(`${line.label} of ${moneyText(line.amount)} removed.`);
      onDone();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not remove it.");
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-wrap items-end gap-2 rounded-md bg-destructive-soft/40 p-2"
    >
      <Field id={`remove-${line.id}`} label="Why remove it?" error={error ?? undefined} className="min-w-48 flex-1">
        <Input
          id={`remove-${line.id}`}
          className="h-8"
          maxLength={300}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          autoFocus
        />
      </Field>
      <Button type="button" size="sm" variant="ghost" onClick={onDone}>
        Keep
      </Button>
      <Button type="submit" size="sm" variant="destructive" disabled={remove.isPending}>
        {remove.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
        Remove
      </Button>
    </form>
  );
}

function Lines({ lines, canManage }: { lines: CostLine[]; canManage: boolean }) {
  const [removing, setRemoving] = useState<string | null>(null);
  const head = "text-[11px] tracking-wider uppercase";

  return (
    <Table className="min-w-[640px] text-[13px]">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={head}>Date</TableHead>
          <TableHead className={head}>Cost</TableHead>
          <TableHead className={head}>Details</TableHead>
          <TableHead className={cn(head, "text-right")}>Amount</TableHead>
          {canManage ? <TableHead className="w-24" aria-label="Actions" /> : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {lines.map((line) => {
          const struck = Boolean(line.reversal || line.reversed);

          return (
            <TableRow key={line.id} className={cn("align-top", struck && "text-muted-foreground")}>
              <TableCell className="py-2.5">{formatDate(line.date)}</TableCell>
              <TableCell className="py-2.5">
                <span className="font-medium">{line.label}</span>
                <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                  {line.source === "AUTO" ? (
                    <>
                      <Lock className="size-3" aria-hidden /> Automatic
                    </>
                  ) : (
                    `Added by ${line.createdBy}`
                  )}
                </span>
              </TableCell>
              <TableCell className="py-2.5 whitespace-normal">
                {line.description}
                {line.reference ? <span className="text-muted-foreground"> · {line.reference}</span> : null}
                {line.reversed ? (
                  <StatusChip tone="danger" className="ml-2">
                    Removed
                  </StatusChip>
                ) : null}
                {removing === line.id ? (
                  <div className="mt-2">
                    <RemoveCost line={line} onDone={() => setRemoving(null)} />
                  </div>
                ) : null}
              </TableCell>
              <TableCell className={cn("py-2.5 text-right font-medium tabular-nums", struck && "line-through")}>
                {moneyText(line.amount)}
              </TableCell>
              {canManage ? (
                <TableCell className="py-1.5 text-right">
                  {line.removable && removing !== line.id ? (
                    <Button
                      size="xs"
                      variant="ghost"
                      className="text-muted-foreground"
                      onClick={() => setRemoving(line.id)}
                    >
                      <Trash2 aria-hidden />
                      Remove
                    </Button>
                  ) : null}
                </TableCell>
              ) : null}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function CostSheetView({ lotId }: { lotId: string }) {
  const { data: user } = useCurrentUser();
  const sheet = useCostSheet(lotId);
  const [adding, setAdding] = useState(0);
  const canManage = hasPermission(user, "costing.manage");

  if (sheet.isError) {
    return (
      <ErrorState title="Could not load this lot's costs" error={sheet.error} onRetry={() => void sheet.refetch()} />
    );
  }

  if (!sheet.data) {
    return (
      <div className="grid gap-4" aria-busy>
        <div className="grid gap-3 sm:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <StatCardSkeleton key={index} />
          ))}
        </div>
        <Skeleton className="h-48" />
      </div>
    );
  }

  const { lot, lines } = sheet.data;
  const status = STATUS_LABEL[lot.status];
  const nonZero = lot.groups.filter((group) => Number(group.amount) !== 0);

  return (
    <div className="grid content-start gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{lot.lotNumber}</h2>
            <StatusChip tone={status.tone}>{status.label}</StatusChip>
          </div>
          <p className="text-[13px] text-muted-foreground">
            {lot.article.name} · {lot.article.code} · {lot.fabricName}
          </p>
        </div>
        {canManage && lot.status !== "CANCELLED" ? (
          <Button onClick={() => setAdding(Date.now())}>
            <Plus aria-hidden />
            Add cost
          </Button>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Total cost"
          icon={Calculator}
          value={moneyText(lot.total)}
          context="Everything posted so far"
        />
        <StatCard
          label="Packed pieces"
          icon={PackageCheck}
          value={n(lot.pieces.packed)}
          context={`${n(lot.pieces.cut)} cut · ${n(lot.pieces.good)} Good from stitching`}
        />
        <StatCard
          label="Cost per piece"
          icon={Layers}
          value={lot.perPiece === null ? "—" : moneyText(lot.perPiece)}
          tone={lot.perPiece === null ? "default" : lot.final ? "success" : "warning"}
          context={
            lot.perPiece === null
              ? "Shown once pieces are packed"
              : lot.final
                ? "Final: the lot is completed"
                : "Provisional: changes as work and costs post"
          }
        />
      </div>

      <section className="grid gap-3 rounded-lg border bg-card p-4 sm:p-5" aria-labelledby="breakdown-heading">
        <h3 id="breakdown-heading" className="text-sm font-semibold">
          Where the money went
        </h3>
        <Breakdown lot={lot} />
        {nonZero.length > 1 ? (
          <p className="border-t pt-3 text-xs text-muted-foreground">
            {nonZero.map((group) => `${group.label} ${moneyText(group.amount)}`).join(" + ")} ={" "}
            <span className="font-medium text-foreground">{moneyText(lot.total)}</span>
          </p>
        ) : null}
      </section>

      <section className="overflow-hidden rounded-lg border bg-card" aria-labelledby="lines-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b px-4 py-3">
          <h3 id="lines-heading" className="text-sm font-semibold">
            Cost lines <span className="font-normal text-muted-foreground">· {lines.length}</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Automatic lines follow their documents: reverse the document to change them.
          </p>
        </div>
        {lines.length === 0 ? (
          <EmptyState
            icon={Calculator}
            title="No costs yet"
            description="Fabric, cutting, stitching and packing costs appear as their work is posted."
          />
        ) : (
          <Lines lines={lines} canManage={canManage} />
        )}
      </section>

      {adding ? (
        <AddCostDialog key={adding} lot={lot} onOpenChange={(open) => (open ? undefined : setAdding(0))} />
      ) : null}
    </div>
  );
}

export function CostingPage() {
  const url = useUrlFilters(["q", "status", "lot"]);
  const lots = useCostLots({
    search: url.filters.q || undefined,
    status: url.filters.status || undefined,
    page: url.page,
    pageSize: url.pageSize,
  });
  // With none picked, the first lot in the list.
  const selected = url.filters.lot || lots.data?.lots[0]?.id || "";

  return (
    <RequirePermission permission="costing.view" title="Costing">
      <Page
        title="Costing"
        description="What each lot cost to make. Fabric, cutting, stitching and packing post here by themselves; add only accessories and other costs."
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
          <LotList
            selected={selected}
            onSelect={(lot) => {
              url.setFilters({ lot });
              // On a phone the sheet sits below the list: bring it into view.
              if (window.matchMedia("(max-width: 1023px)").matches) {
                requestAnimationFrame(() =>
                  document.getElementById("cost-sheet")?.scrollIntoView({ behavior: "smooth", block: "start" }),
                );
              }
            }}
          />
          <div id="cost-sheet" className="min-w-0 scroll-mt-20">
            {selected ? (
              <CostSheetView key={selected} lotId={selected} />
            ) : lots.data ? (
              <EmptyState icon={Calculator} title="Pick a lot" description="Its cost sheet shows here." />
            ) : null}
          </div>
        </div>
      </Page>
    </RequirePermission>
  );
}
