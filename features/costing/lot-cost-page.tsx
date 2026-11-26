"use client";

import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  IndianRupee,
  Loader2,
  Lock,
  LockOpen,
  PackageCheck,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate, todayISO } from "@/features/fabric/lib/format";
import { moneyText } from "@/features/production/lib/format";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import { CostBreakdown, ShareBars } from "./cost-charts";
import { Panel, STATUS } from "./costing-page";
import {
  MANUAL_COST_KINDS,
  useAddCost,
  useCompleteLot,
  useCostSheet,
  useRemoveCost,
  useReopenLot,
  type CostLine,
  type CostSheet,
  type LotCostSummary,
  type ManualCostKind,
} from "./costing.api";

const MONEY = /^\d{1,8}(\.\d{1,2})?$/;

const n = (value: number) => value.toLocaleString("en-IN");

const LINE_PAGE_SIZE = 25;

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
              {add.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
              Add cost
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Confirms completing: what becomes final, and anything left over that will not count. */
function CompleteDialog({ sheet, onOpenChange }: { sheet: CostSheet; onOpenChange: (open: boolean) => void }) {
  const complete = useCompleteLot();
  const [error, setError] = useState<string | null>(null);
  const { lot, completion } = sheet;

  const submit = async () => {
    setError(null);

    try {
      const done = await complete.mutateAsync(lot.id);

      toast.success(`${lot.lotNumber} completed. Its cost per piece is final: ${moneyText(done.lot.perPiece)}.`);
      onOpenChange(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not complete the lot.");
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Complete {lot.lotNumber}?</DialogTitle>
          <DialogDescription>
            Its cost becomes final and nothing more can be posted to it (stitching, packing or costs) until it is
            reopened.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-[13px]">
          {error ? <FormAlert>{error}</FormAlert> : null}
          <dl className="grid grid-cols-3 gap-3 rounded-lg border bg-muted/40 p-3">
            <div>
              <dt className="text-xs text-muted-foreground">Total cost</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{moneyText(lot.total)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Packed</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{n(lot.pieces.packed)} pcs</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Per piece</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{moneyText(lot.perPiece)}</dd>
            </div>
          </dl>
          {completion.warnings.length > 0 ? (
            <ul className="grid gap-1.5">
              {completion.warnings.map((warning) => (
                <li key={warning} className="flex gap-2 text-warning">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span className="text-foreground">{warning}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Not yet
          </Button>
          <Button type="button" disabled={complete.isPending} onClick={() => void submit()}>
            {complete.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Lock aria-hidden />}
            Complete {lot.lotNumber}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReopenDialog({ lot, onOpenChange }: { lot: LotCostSummary; onOpenChange: (open: boolean) => void }) {
  const reopen = useReopenLot();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (reason.trim().length < 3) return setError("Give a reason (at least 3 characters).");

    try {
      await reopen.mutateAsync({ lotId: lot.id, reason: reason.trim() });
      toast.success(`${lot.lotNumber} reopened. Its cost per piece is provisional again.`);
      onOpenChange(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not reopen the lot.");
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reopen {lot.lotNumber}?</DialogTitle>
          <DialogDescription>
            Work and costs can post to it again, and its cost per piece becomes provisional until it is completed again.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-4">
          <Field id="reopen-reason" label="Why reopen it?" error={error ?? undefined}>
            <Textarea
              id="reopen-reason"
              rows={2}
              maxLength={300}
              placeholder="e.g. A late printing bill came in"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              autoFocus
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Keep completed
            </Button>
            <Button type="submit" variant="outline" disabled={reopen.isPending}>
              {reopen.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <LockOpen aria-hidden />}
              Reopen
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Whether the lot can be completed, and if not, exactly what is in the way. */
function CompletionPanel({
  sheet,
  canDecide,
  onReopen,
}: {
  sheet: CostSheet;
  canDecide: boolean;
  onReopen: () => void;
}) {
  const { lot, completion } = sheet;

  if (lot.status === "CANCELLED") {
    return (
      <p className="rounded-xl border bg-muted/40 px-4 py-3 text-[13px] text-muted-foreground">
        This lot is cancelled. Its costs are kept for the record.
      </p>
    );
  }

  if (lot.status === "COMPLETED") {
    return (
      <section
        aria-label="Lot completed"
        className="flex flex-wrap items-center gap-3 rounded-xl border border-success/30 bg-success-soft px-4 py-3"
      >
        <Lock className="size-5 shrink-0 text-success" aria-hidden />
        <p className="min-w-0 flex-1 text-[13px]">
          <span className="font-semibold">Completed: the cost is final.</span>{" "}
          <span className="text-muted-foreground">
            {moneyText(lot.perPiece)} a piece over {n(lot.pieces.packed)} packed. Nothing more can post to this lot until
            it is reopened.
          </span>
        </p>
        {canDecide ? (
          <Button variant="outline" size="sm" onClick={onReopen}>
            <LockOpen aria-hidden />
            Reopen
          </Button>
        ) : null}
      </section>
    );
  }

  return (
    <section
      aria-labelledby="completion-title"
      className={cn(
        "grid gap-3 rounded-xl border px-4 py-3.5",
        completion.canComplete ? "border-success/30 bg-success-soft" : "bg-card shadow-xs",
      )}
    >
      <div className="flex flex-wrap items-start gap-3">
        {completion.canComplete ? (
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
        ) : (
          <Calculator className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <h2 id="completion-title" className="text-[13px] font-semibold">
            {completion.canComplete ? "Ready to complete" : "Not ready to complete yet"}
          </h2>
          <p className="text-xs text-muted-foreground">
            {completion.canComplete && canDecide
              ? "Use Complete lot to make the cost per piece final. Until then it is provisional and moves as work and costs post."
              : "Completing makes the cost per piece final. Until then it is provisional and moves as work and costs post."}
          </p>
        </div>
      </div>
      {completion.blockers.length + completion.warnings.length > 0 ? (
        <ul className="grid gap-1.5 pl-8 text-[13px]">
          {completion.blockers.map((blocker) => (
            <li key={blocker} className="flex gap-2">
              <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
              <span>
                <span className="sr-only">Must be done first: </span>
                {blocker}
              </span>
            </li>
          ))}
          {completion.warnings.map((warning) => (
            <li key={warning} className="flex gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
              <span>
                <span className="sr-only">Note: </span>
                {warning}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** Cut → Good → Packed, each as a share of what was cut. */
function PiecesPanel({ lot }: { lot: LotCostSummary }) {
  const cut = Math.max(1, lot.pieces.cut);
  const rows = [
    { key: "cut", label: "Cut", value: lot.pieces.cut },
    { key: "good", label: "Good", value: lot.pieces.good },
    { key: "packed", label: "Packed", value: lot.pieces.packed },
  ].map((row) => ({ ...row, share: (row.value / cut) * 100, value: `${n(row.value)} pcs` }));

  return (
    <ShareBars
      rows={rows}
      label="Pieces"
      footer={{
        label: "Cost per packed piece",
        value: lot.perPiece === null ? "—" : moneyText(lot.perPiece),
      }}
    />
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

const SOURCES = [
  { value: "", label: "All" },
  { value: "AUTO", label: "Automatic" },
  { value: "MANUAL", label: "Added by hand" },
] as const;

/** Every cost line: searchable, by source, a page at a time; hand-added ones can be removed. */
function CostLines({ lines, canRemove }: { lines: CostLine[]; canRemove: boolean }) {
  const [source, setSource] = useState<"" | "AUTO" | "MANUAL">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(LINE_PAGE_SIZE);
  const [removing, setRemoving] = useState<string | null>(null);
  const needle = search.trim().toLowerCase();
  const shown = lines.filter(
    (line) =>
      (!source || line.source === source) &&
      (!needle ||
        `${line.label} ${line.description} ${line.reference ?? ""} ${line.createdBy}`.toLowerCase().includes(needle)),
  );
  const rows = shown.slice((page - 1) * pageSize, page * pageSize);
  const sum = shown.reduce((total, line) => total + Number(line.amount), 0);
  const filter = (patch: () => void) => {
    patch();
    setPage(1);
  };

  return (
    <section className="grid gap-3" aria-labelledby="lines-heading">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="lines-heading" className="text-[15px] font-semibold">
            Cost lines <span className="font-normal text-muted-foreground">· {n(lines.length)}</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Automatic lines follow their documents: reverse the document to change them.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          label="Search cost lines"
          placeholder="Search cost, details, bill no…"
          value={search}
          onChange={(value) => filter(() => setSearch(value))}
          className="w-full bg-card sm:w-72 lg:w-80"
        />
        <Tabs
          value={source}
          onValueChange={(value) => filter(() => setSource(value as (typeof SOURCES)[number]["value"]))}
          className="gap-0"
        >
          <TabsList aria-label="Which costs">
            {SOURCES.map((item) => (
              <TabsTrigger key={item.label} value={item.value}>
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <p className="ml-auto text-xs text-muted-foreground tabular-nums">
          {n(shown.length)} {shown.length === 1 ? "line" : "lines"} · {moneyText(sum)}
        </p>
      </div>
      <div className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
        {lines.length === 0 ? (
          <EmptyState
            icon={Calculator}
            title="No costs yet"
            description="Fabric, cutting, stitching and packing costs appear as their work is posted."
          />
        ) : shown.length === 0 ? (
          <EmptyState title="No cost line matches" description="Try another search, or show all costs." />
        ) : (
          <Table className="min-w-[640px] text-[13px]">
            <TableHeader className="bg-muted/40">
              <TableRow className="hover:bg-transparent">
                <TableHead>Date</TableHead>
                <TableHead>Cost</TableHead>
                <TableHead>Details</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                {canRemove ? (
                  <TableHead className="w-24">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((line) => {
                const struck = line.reversal || line.reversed;

                return (
                  <TableRow key={line.id} className={cn("align-top", struck && "text-muted-foreground")}>
                    <TableCell className="py-2.5 whitespace-nowrap">{formatDate(line.date)}</TableCell>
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
                    <TableCell
                      className={cn("py-2.5 text-right font-medium tabular-nums", struck && "line-through")}
                    >
                      {moneyText(line.amount)}
                    </TableCell>
                    {canRemove ? (
                      <TableCell className="py-1.5 text-right">
                        {line.removable && removing !== line.id ? (
                          <Button
                            size="xs"
                            variant="ghost"
                            className="text-muted-foreground hover:text-destructive"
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
        )}
      </div>
      {shown.length > 0 ? (
        <ListPagination
          page={page}
          pageSize={pageSize}
          total={shown.length}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      ) : null}
    </section>
  );
}

/** One lot's cost: whether it can be completed, the totals, where the money went and every line. */
export function LotCostPage() {
  const { lotId } = useParams<{ lotId: string }>();
  const router = useRouter();
  const search = useSearchParams();
  const { data: user } = useCurrentUser();
  const sheet = useCostSheet(lotId);
  // ?do=add (from the list's row menu) opens Add cost once the sheet is in.
  const [dialog, setDialog] = useState<"add" | "complete" | "reopen" | null>(() =>
    search.get("do") === "add" ? "add" : null,
  );
  const canAdd = hasPermission(user, "costing.manage");
  const canDecide = hasPermission(user, "production.manage");
  const data = sheet.data;
  const lot = data?.lot;
  const open = lot && lot.status !== "COMPLETED" && lot.status !== "CANCELLED";
  const added = lot
    ? lot.groups
        .filter((group) => ["ACCESSORIES", "PROCESSING", "OTHER_DIRECT"].includes(group.key))
        .reduce((sum, group) => sum + Number(group.amount), 0)
    : 0;

  const close = (next: boolean) => {
    if (next) return;

    setDialog(null);

    if (search.get("do")) router.replace(`/costing/${lotId}`);
  };

  return (
    <RequirePermission permission="costing.view" title="Costing">
      <Page
        title={lot?.lotNumber ?? (sheet.isLoading ? "Lot cost" : "Lot not found")}
        back={{ href: "/costing", label: "Back to all lots" }}
        description={
          lot ? (
            <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
              <StatusChip tone={STATUS[lot.status].tone}>{STATUS[lot.status].label}</StatusChip>
              <span>
                {lot.article.name} · {lot.article.code} ·{" "}
                {lot.source === "WASTAGE" ? "made from wastage" : lot.fabricName} · {formatDate(lot.productionDate)}
              </span>
            </span>
          ) : undefined
        }
        actions={
          <>
            {lot && canAdd && open ? (
              <Button variant="outline" onClick={() => setDialog("add")}>
                <Plus aria-hidden />
                Add cost
              </Button>
            ) : null}
            {lot && canDecide && lot.status === "ACTIVE" ? (
              <Button
                disabled={!data.completion.canComplete}
                title={data.completion.canComplete ? undefined : "See what is still open, below"}
                onClick={() => setDialog("complete")}
              >
                <Lock aria-hidden />
                Complete lot
              </Button>
            ) : null}
            {lot && canDecide && lot.status === "COMPLETED" ? (
              <Button variant="outline" onClick={() => setDialog("reopen")}>
                <LockOpen aria-hidden />
                Reopen lot
              </Button>
            ) : null}
          </>
        }
      >
        {sheet.isError ? (
          <ErrorState title="Could not load this lot's costs" error={sheet.error} onRetry={() => void sheet.refetch()} />
        ) : !data || !lot ? (
          <div className="grid gap-5" aria-busy>
            <Skeleton className="h-20 rounded-xl" />
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => (
                <StatCardSkeleton key={index} />
              ))}
            </div>
            <Skeleton className="h-64 rounded-xl" />
          </div>
        ) : (
          <div className="grid gap-6">
            <CompletionPanel
              sheet={data}
              canDecide={canDecide}
              onReopen={() => setDialog("reopen")}
            />

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard
                label="Total cost"
                icon={IndianRupee}
                value={moneyText(lot.total)}
                context={`${n(data.lines.length)} cost ${data.lines.length === 1 ? "line" : "lines"}`}
              />
              <StatCard
                label="Cost per piece"
                icon={Calculator}
                value={lot.perPiece === null ? "—" : moneyText(lot.perPiece)}
                tone={lot.perPiece === null ? "default" : lot.final ? "success" : "warning"}
                context={
                  lot.perPiece === null
                    ? "Shown once pieces are packed"
                    : lot.final
                      ? "Final: the lot is completed"
                      : "Provisional until completed"
                }
              />
              <StatCard
                label="Packed pieces"
                icon={PackageCheck}
                value={n(lot.pieces.packed)}
                context={`of ${n(lot.pieces.good)} Good · ${n(lot.pieces.cut)} cut`}
              />
              <StatCard
                label="Added by hand"
                icon={Plus}
                value={moneyText(added)}
                context="Accessories, printing and other"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
              <Panel
                title="Where the money went"
                description={`Share of ${moneyText(lot.total)} by kind of cost.`}
                className="lg:col-span-3"
              >
                <CostBreakdown groups={lot.groups} total={lot.total} />
              </Panel>
              <Panel
                title="Pieces"
                description="The cost per piece is the total over the packed pieces."
                className="lg:col-span-2"
              >
                <PiecesPanel lot={lot} />
              </Panel>
            </div>

            <CostLines lines={data.lines} canRemove={canAdd && Boolean(open)} />
          </div>
        )}

        {data && lot && dialog === "add" && canAdd && open ? <AddCostDialog lot={lot} onOpenChange={close} /> : null}
        {data && dialog === "complete" ? <CompleteDialog sheet={data} onOpenChange={close} /> : null}
        {lot && dialog === "reopen" ? <ReopenDialog lot={lot} onOpenChange={close} /> : null}
      </Page>
    </RequirePermission>
  );
}
