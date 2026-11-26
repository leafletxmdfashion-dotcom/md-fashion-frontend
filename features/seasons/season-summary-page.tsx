"use client";

import { ArrowRightLeft, FolderOpen, Scissors, Search } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { Page } from "@/components/page-header";
import { ErrorState } from "@/components/states";
import { StatCard, StatCardSkeleton } from "@/components/stat-card";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate, formatMoney } from "@/features/fabric/lib/format";

import { seasonSlug } from "./season-context";
import { useSeasonSummary, type SeasonSummary } from "./seasons.api";

const n = (value: number) => value.toLocaleString("en-IN", { maximumFractionDigits: 2 });

/** What the season did, then what it handed on. Money tiles only for those who may see it. */
function Figures({ data }: { data: SeasonSummary }) {
  const { figures, season } = data;
  const closed = season.status === "CLOSED";
  const work = [
    { label: "Pieces cut", value: n(figures.cut) },
    { label: "Stitched (Good)", value: n(figures.stitched) },
    { label: "Packed", value: n(figures.packed) },
    { label: "Dispatched", value: n(figures.dispatched) },
    { label: "Fabric bought", value: n(figures.fabricBought) },
    { label: "Fabric used", value: n(figures.fabricUsed) },
    ...(figures.cost === null ? [] : [{ label: "Cost posted", value: formatMoney(figures.cost) }]),
    ...(figures.cuttingPay === null ? [] : [{ label: "Cutting masters' pay", value: formatMoney(figures.cuttingPay) }]),
  ];
  const handed = [
    { label: "Fabric in store", value: n(figures.fabricLeft) },
    { label: "Pieces in godown", value: n(figures.godownLeft) },
    { label: "Lots still open", value: n(figures.openLots) },
    ...(figures.payable === null ? [] : [{ label: "Owed to people", value: formatMoney(figures.payable) }]),
  ];

  return (
    <div className="grid gap-6">
      <section aria-labelledby="season-work" className="grid gap-3">
        <h2 id="season-work" className="text-[15px] font-semibold">
          Work in the season
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {work.map((item) => (
            <StatCard key={item.label} label={item.label} value={item.value} />
          ))}
        </div>
      </section>
      <section aria-labelledby="season-handed" className="grid gap-3">
        <div>
          <h2 id="season-handed" className="text-[15px] font-semibold">
            {closed ? "Handed on to the next season" : "Standing today"}
          </h2>
          <p className="text-xs text-muted-foreground">
            {closed
              ? `As it stood on ${formatDate(season.endDate!)}, saved when the season ended.`
              : "Carries on into the next season when this one ends."}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {handed.map((item) => (
            <StatCard key={item.label} label={item.label} value={item.value} />
          ))}
        </div>
      </section>
    </div>
  );
}

/** Every lot worked in the season, with what was done to it in the season. */
function Lots({ data, linkLots }: { data: SeasonSummary; linkLots: boolean }) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const lots = data.lots.filter(
    (lot) => !term || lot.lotNumber.toLowerCase().includes(term) || lot.item.toLowerCase().includes(term),
  );

  return (
    <section aria-labelledby="season-lots" className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="season-lots" className="text-[15px] font-semibold">
            Lots worked this season
          </h2>
          <p className="text-xs text-muted-foreground">
            Pieces cut, stitched and packed within the season&apos;s dates.
          </p>
        </div>
        <InputGroup className="w-full sm:w-64">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Search lots"
            placeholder="Lot or item"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Lot</TableHead>
              <TableHead>Item</TableHead>
              <TableHead className="text-right">Cut</TableHead>
              <TableHead className="text-right">Stitched</TableHead>
              <TableHead className="text-right">Packed</TableHead>
              <TableHead>Across seasons</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lots.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  {data.lots.length === 0 ? "No lot was worked this season." : `No lot matches “${search.trim()}”.`}
                </TableCell>
              </TableRow>
            ) : (
              lots.map((lot) => (
                <TableRow key={lot.lotId}>
                  <TableCell className="font-medium whitespace-nowrap">
                    {linkLots ? (
                      <Link href={`/costing/${lot.lotId}`} className="text-link hover:underline">
                        {lot.lotNumber}
                      </Link>
                    ) : (
                      lot.lotNumber
                    )}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {formatDate(lot.productionDate)}
                    </span>
                  </TableCell>
                  <TableCell>{lot.item}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(lot.cut)}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(lot.stitched)}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(lot.packed)}</TableCell>
                  <TableCell>
                    <span className="flex flex-wrap gap-1">
                      {lot.carriedIn ? <StatusChip tone="info">Carried in</StatusChip> : null}
                      {lot.carriesOn ? <StatusChip tone="warning">Carries on</StatusChip> : null}
                      {!lot.carriedIn && !lot.carriesOn ? (
                        <span className="text-xs text-muted-foreground">This season only</span>
                      ) : null}
                    </span>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

/** One season at a glance: what it did, what it handed on, and the lots worked in it. */
export function SeasonSummaryPage() {
  const { seasonId } = useParams<{ seasonId: string }>();
  const { data: user } = useCurrentUser();
  const summary = useSeasonSummary(seasonId);
  const data = summary.data;
  const season = data?.season;

  return (
    <RequirePermission permission="seasons.view" title="Season summary">
      <Page
        title={season ? season.name : "Season summary"}
        back={{ href: "/seasons", label: "Seasons" }}
        description={
          season
            ? `${formatDate(season.startDate)} – ${season.endDate ? formatDate(season.endDate) : "today"} · ${n(season.days)} days · ${season.status === "OPEN" ? "open" : `ended by ${season.closedBy}`}`
            : undefined
        }
        actions={
          season ? (
            <>
              {season.status === "CLOSED" ? (
                <Button
                  variant="outline"
                  render={<Link href={`/dashboard?season=${seasonSlug(season)}`} />}
                  nativeButton={false}
                >
                  <FolderOpen aria-hidden />
                  Open in app
                </Button>
              ) : null}
              {hasPermission(user, "payments.view") ? (
                <Button
                  variant="outline"
                  render={<Link href={`/karigar/cutting-pay?season=${seasonSlug(season)}`} />}
                  nativeButton={false}
                >
                  <Scissors aria-hidden />
                  Cutting pay
                </Button>
              ) : null}
            </>
          ) : null
        }
      >
        {summary.isError ? (
          <ErrorState title="Could not load the season" error={summary.error} onRetry={() => void summary.refetch()} />
        ) : !data ? (
          <div className="grid gap-4" aria-busy>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => (
                <StatCardSkeleton key={index} context={false} />
              ))}
            </div>
            <Skeleton className="h-64 rounded-xl" />
          </div>
        ) : (
          <div className="grid gap-8">
            <Figures data={data} />
            <Lots data={data} linkLots={hasPermission(user, "costing.view")} />
            {data.lots.some((lot) => lot.carriedIn || lot.carriesOn) ? (
              <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <ArrowRightLeft className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                A lot can span seasons: work is counted in the season it was done, and an open lot simply carries on.
              </p>
            ) : null}
          </div>
        )}
      </Page>
    </RequirePermission>
  );
}
