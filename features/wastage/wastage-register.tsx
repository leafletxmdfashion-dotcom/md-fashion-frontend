"use client";

import { Download, Recycle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState, ErrorState } from "@/components/states";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { FabricCombobox } from "@/features/fabric/components/fabric-combobox";
import { useFabricOptions } from "@/features/fabric/hooks/use-fabric";
import { formatDate } from "@/features/fabric/lib/format";
import { useSeason } from "@/features/seasons/season-context";
import { ApiError } from "@/lib/api-client";
import { downloadServerCsv } from "@/lib/csv";

import { useSetUsedUp, useWastageRegister, type WastageRegisterRow, type WastageReuse } from "./wastage-sources";

const STATUS = {
  AVAILABLE: { label: "Available", tone: "success" },
  USED_UP: { label: "Used up", tone: "neutral" },
  REFERENCE: { label: "Fabric only", tone: "info" },
} as const;

const STATUS_ITEMS = [
  { value: "ALL", label: "All" },
  { value: "AVAILABLE", label: "Available" },
  { value: "USED_UP", label: "Used up" },
];

const UNIT = { KG: "kg", METER: "m" } as const;

const reuseHref = (reuse: WastageReuse) =>
  reuse.kind === "CUTTING" ? `/cutting/${reuse.id}` : `/stitching?tab=wastage&q=${encodeURIComponent(reuse.code)}`;

function Reuses({ row }: { row: WastageRegisterRow }) {
  if (row.reuses.length === 0) return <span className="text-muted-foreground">Not reused yet</span>;

  return (
    <ul className="grid gap-0.5">
      {row.reuses.map((reuse) => (
        <li key={`${reuse.kind}:${reuse.id}`} className={reuse.deleted ? "text-muted-foreground line-through" : undefined}>
          <Link href={reuseHref(reuse)} className="font-medium text-link hover:underline">
            {reuse.code}
          </Link>{" "}
          {reuse.article} · {reuse.pieces} pcs · {reuse.lotNumber}
          <span className="text-muted-foreground">
            {" "}
            · {formatDate(reuse.date)} · {reuse.by}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Stock & ledger → Wastage: every offcut cutting left, with what was made from it. The weight is
 * what cutting worked out, shown as an estimate: reuse is counted in pieces and never subtracted,
 * so an offcut stays available until someone marks it used up.
 */
export function WastageRegister() {
  const { data: user } = useCurrentUser();
  const season = useSeason();
  const fabrics = useFabricOptions();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [fabricId, setFabricId] = useState("");
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const setUsedUp = useSetUsedUp();
  const canMark = hasPermission(user, "production.manage");
  const filters = {
    search: search.trim(),
    status: status === "ALL" ? undefined : status,
    fabricId,
    // The season shown; in the open season, offcuts earlier seasons left are listed too.
    seasonId: season?.season?.id,
    carried: season?.season && !season.archive ? "1" : undefined,
  };
  const pageSize = 25;
  const register = useWastageRegister({ ...filters, page, pageSize });
  const rows = register.data?.rows;
  const total = register.data?.total ?? 0;
  const filtered = Boolean(filters.search || filters.status || fabricId);
  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };

  const mark = async (row: WastageRegisterRow, usedUp: boolean) => {
    try {
      await setUsedUp.mutateAsync({ id: row.id, usedUp });
      toast.success(usedUp ? "Marked used up. It no longer shows in the picker." : "Available again.");
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Could not save.");
    }
  };

  const exportCsv = async () => {
    setExporting(true);

    try {
      await downloadServerCsv("/wastage/register/export", filters);
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Could not export.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <section aria-label="Wastage register" className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          aria-label="Search wastage"
          placeholder="Search fabric, lot, cutting or colour"
          className="w-full sm:w-64"
          value={search}
          onChange={(event) => change(setSearch)(event.target.value)}
        />
        <FabricCombobox
          aria-label="Fabric"
          placeholder="All fabrics"
          fabrics={fabrics.data ?? []}
          value={fabricId}
          onChange={change(setFabricId)}
          clearable
          className="w-full sm:w-56"
        />
        <Select items={STATUS_ITEMS} value={status} onValueChange={(next) => change(setStatus)(next ?? "ALL")}>
          <SelectTrigger className="w-full sm:w-36" aria-label="Status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          className="sm:ml-auto"
          disabled={exporting || total === 0}
          onClick={() => void exportCsv()}
        >
          <Download aria-hidden />
          Export
        </Button>
      </div>

      <p className="text-[13px] text-muted-foreground">
        Weights are estimates from cutting. Pieces made from wastage are counted, not weighed, so nothing is subtracted
        here.
      </p>

      <div className="overflow-x-auto rounded-lg border bg-card">
        {register.isError ? (
          <ErrorState title="Could not load wastage" error={register.error} onRetry={() => void register.refetch()} />
        ) : !rows ? (
          <div className="grid gap-2 p-4" aria-busy="true" aria-label="Loading wastage">
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Recycle}
            title={filtered ? "No wastage matches" : "No wastage listed yet"}
            description={
              filtered
                ? "Try another fabric, status or search."
                : "When a cutting is finalized, what was left of each Thaan is listed here."
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fabric</TableHead>
                <TableHead>From</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Estimated</TableHead>
                <TableHead>Reused as</TableHead>
                <TableHead>Status</TableHead>
                {canMark ? <TableHead className="sr-only">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={`${row.kind}:${row.id}`} className="align-top">
                  <TableCell>
                    <span className="font-medium">{row.fabric.name}</span>
                    {row.colour ? <span className="text-muted-foreground"> · {row.colour}</span> : null}
                  </TableCell>
                  <TableCell>
                    {row.batch ? (
                      <>
                        <Link href={`/cutting/${row.batch.id}`} className="font-medium text-link hover:underline">
                          {row.batch.code}
                        </Link>{" "}
                        <span className="text-muted-foreground">
                          {row.lot?.lotNumber}
                          {row.thaan ? ` · ${row.thaan}` : ""}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">Scrap, not listed</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {row.date ? formatDate(row.date) : "—"}
                    {row.season && row.season.id !== season?.season?.id ? (
                      <span className="block text-xs text-muted-foreground">{row.season.name}</span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">
                    {row.estimate ? `≈ ${row.estimate.quantity} ${UNIT[row.estimate.unit]}` : "—"}
                  </TableCell>
                  <TableCell className="min-w-64 text-[13px]">
                    <Reuses row={row} />
                  </TableCell>
                  <TableCell>
                    <StatusChip tone={STATUS[row.status].tone}>{STATUS[row.status].label}</StatusChip>
                  </TableCell>
                  {canMark ? (
                    <TableCell className="text-right">
                      {row.kind === "LISTED_OFFCUT" ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={setUsedUp.isPending}
                          aria-label={`${row.status === "USED_UP" ? "Mark available" : "Mark used up"}: ${row.fabric.name} ${row.batch?.code ?? ""}`}
                          onClick={() => void mark(row, row.status !== "USED_UP")}
                        >
                          {row.status === "USED_UP" ? "Mark available" : "Mark used up"}
                        </Button>
                      ) : null}
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {total > pageSize ? (
        <div className="flex items-center justify-end gap-2 text-[13px]">
          <span className="text-muted-foreground">
            {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
          </span>
          <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <Button variant="outline" size="sm" disabled={page * pageSize >= total} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      ) : null}
    </section>
  );
}
