"use client";

import { CalendarClock, Download, Loader2, Scissors } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Page } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate } from "@/features/fabric/lib/format";
import { BalanceText, balanceWord } from "@/features/payments/ledger";
import { karigarCode, moneyText } from "@/features/production/lib/format";
import { ApiError } from "@/lib/api-client";
import { downloadServerCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";

import { useSeason } from "./season-context";
import {
  useCuttingMasters,
  useSeasonRates,
  useSetSeasonRate,
  useStatement,
  type MasterSummary,
  type Season,
  type SeasonRate,
  type Statement,
} from "./seasons.api";

const n = (value: number) => value.toLocaleString("en-IN");

/** One item's season rate, saved when the field is left (or Enter pressed). */
function RateRow({ seasonId, row, editable }: { seasonId: string; row: SeasonRate; editable: boolean }) {
  const setRate = useSetSeasonRate();
  const [value, setValue] = useState(row.rate ?? "");
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const rate = Number(value);

    if (value === "" || (row.rate !== null && rate === Number(row.rate))) return;

    if (!Number.isFinite(rate) || rate < 0) return setError("Enter a rate of 0 or more.");

    setError(null);

    try {
      await setRate.mutateAsync({ id: seasonId, articleId: row.articleId, rate });
      toast.success(`${row.item}: ${moneyText(rate)} per piece.`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save the rate.");
    }
  };

  return (
    <TableRow>
      <TableCell>
        <span className="font-medium">{row.item}</span>
        <span className="ml-2 text-xs text-muted-foreground">{row.code}</span>
      </TableCell>
      <TableCell className="text-right tabular-nums">{n(row.cut)}</TableCell>
      <TableCell className="w-44">
        {editable ? (
          <div className="grid gap-1">
            <InputGroup>
              <InputGroupAddon>
                <InputGroupText>Rs</InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                aria-label={`Rate per piece for ${row.item}`}
                aria-invalid={error ? true : undefined}
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                placeholder="Not set"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                onBlur={() => void save()}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
              />
              {setRate.isPending ? (
                <InputGroupAddon align="inline-end">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                </InputGroupAddon>
              ) : null}
            </InputGroup>
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
          </div>
        ) : row.rate === null ? (
          <StatusChip tone="warning">Not set</StatusChip>
        ) : (
          <span className="tabular-nums">{moneyText(row.rate)}</span>
        )}
      </TableCell>
    </TableRow>
  );
}

/** The season's cutting rate per item: the same for every cutting master. */
function Rates({ season, editable }: { season: Season; editable: boolean }) {
  const rates = useSeasonRates(season.id);

  return (
    <section aria-labelledby="season-rates" className="grid gap-3">
      <div>
        <h2 id="season-rates" className="text-[15px] font-semibold">
          Rates for {season.name}
        </h2>
        <p className="text-xs text-muted-foreground">
          Per piece, the same for every cutting master.
          {editable ? " Type a rate and press Enter; the lots' cutting cost follows it." : ""}
        </p>
      </div>
      <div className="overflow-hidden rounded-xl border bg-card">
        {rates.isError ? (
          <ErrorState title="Could not load the rates" error={rates.error} onRetry={() => void rates.refetch()} />
        ) : !rates.data ? (
          <Skeleton className="h-32" />
        ) : rates.data.length === 0 ? (
          <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">
            Nothing has been cut by a cutting master this season yet.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Pieces cut</TableHead>
                <TableHead>Rate per piece</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rates.data.map((row) => (
                <RateRow key={`${row.articleId}-${row.rate}`} seasonId={season.id} row={row} editable={editable} />
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </section>
  );
}

/** One cutting master in the list: what remains to pay them. */
function MasterButton({
  master,
  selected,
  onSelect,
}: {
  master: MasterSummary;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={cn(
          "grid w-full gap-1 rounded-xl border bg-card p-3 text-left shadow-xs transition-colors outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50",
          selected && "border-primary ring-1 ring-primary",
        )}
      >
        <span className="flex items-center justify-between gap-2">
          <span className="truncate font-semibold">{master.karigar.name}</span>
          {master.settled ? <StatusChip tone="neutral">Settled</StatusChip> : null}
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {n(master.totals.cut)} cut · {n(master.totals.stitched)} stitched
        </span>
        <span className="flex items-baseline justify-between gap-2 text-[13px]">
          <span className="text-muted-foreground">{balanceWord(master.totals.net)}</span>
          <BalanceText value={master.totals.net} />
        </span>
        {master.missingRates.length > 0 ? (
          <span className="text-xs font-medium text-warning">Rate not set: {master.missingRates.join(", ")}</span>
        ) : null}
      </button>
    </li>
  );
}

/** The master's season, laid out like the factory's sheet: per item C and S pieces, then the account. */
function StatementSheet({ statement }: { statement: Statement }) {
  const [exporting, setExporting] = useState(false);
  const { lines, totals } = statement;
  const runningTotals = lines.reduce<number[]>(
    (sums, line) => [...sums, (sums.at(-1) ?? 0) + Number(line.amount)],
    [],
  );

  const exportCsv = async () => {
    setExporting(true);

    try {
      await downloadServerCsv(`/seasons/${statement.season.id}/cutting-pay/${statement.karigar.id}/export`, {});
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Could not export.");
    } finally {
      setExporting(false);
    }
  };

  const account = [
    { label: "Opening balance (before the season)", value: totals.opening, sign: "" },
    { label: "Earned this season", value: totals.earned, sign: "+" },
    ...(Number(totals.other) !== 0 ? [{ label: "Other entries", value: totals.other, sign: "+" }] : []),
    { label: "Kharcha (taken this season)", value: totals.kharcha, sign: "−" },
  ];

  return (
    <section aria-labelledby="statement" className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="statement" className="text-[15px] font-semibold">
            {statement.karigar.name}{" "}
            <span className="font-normal text-muted-foreground">
              {karigarCode(statement.karigar.number)} · {statement.season.name}
            </span>
          </h2>
          <p className="text-xs text-muted-foreground">
            {formatDate(statement.season.from)} – {formatDate(statement.season.to)}
            {statement.settled
              ? ` · settled when the season ended${statement.paidAtCut > 0 ? `, ${n(statement.paidAtCut)} pieces paid at the cut count` : ""}`
              : " · live until the season ends"}
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={exporting || lines.length === 0} onClick={() => void exportCsv()}>
          {exporting ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
          Export
        </Button>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">S.no.</TableHead>
              <TableHead>Item name</TableHead>
              <TableHead className="text-right">C pics</TableHead>
              <TableHead className="text-right">S pics</TableHead>
              <TableHead className="text-right">Difference</TableHead>
              <TableHead className="text-right">Rate</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="text-right">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  Nothing cut this season yet.
                </TableCell>
              </TableRow>
            ) : (
              lines.map((line, index) => (
                <TableRow key={line.articleId}>
                  <TableCell className="tabular-nums">{index + 1}</TableCell>
                  <TableCell>
                    <span className="font-medium">{line.item}</span>
                    <span className="block text-xs text-muted-foreground">
                      {[...new Set(line.lots.map((lot) => lot.lotNumber))].join(", ")}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{n(line.cut)}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(line.stitched)}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", line.pending > 0 && "font-medium text-warning")}>
                    {line.pending > 0 ? `−${n(line.pending)}` : "0"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {line.rate === null ? <StatusChip tone="warning">Not set</StatusChip> : moneyText(line.rate)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{moneyText(line.amount)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{moneyText(runningTotals[index])}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
          {lines.length > 0 ? (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2} className="font-semibold">
                  Total
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{n(totals.cut)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{n(totals.stitched)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {totals.pending > 0 ? `−${n(totals.pending)}` : "0"}
                </TableCell>
                <TableCell />
                <TableCell className="text-right font-semibold tabular-nums">{moneyText(totals.earned)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </div>
      {totals.pending > 0 && !statement.settled ? (
        <p className="text-xs text-muted-foreground">
          Pieces are paid once stitched: {n(totals.pending)} cut pieces are still with stitching.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <dl className="grid content-start rounded-xl border bg-card text-[13px]">
          {account.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-3 border-b px-4 py-2.5">
              <dt className="text-muted-foreground">
                {row.sign ? <span className="mr-1 font-semibold text-foreground">{row.sign}</span> : null}
                {row.label}
              </dt>
              <dd className="tabular-nums">{moneyText(row.value)}</dd>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-3 px-4 py-3">
            <dt className="font-semibold">= {balanceWord(totals.net)}</dt>
            <dd>
              <BalanceText value={totals.net} className="text-base" />
            </dd>
          </div>
        </dl>

        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Money this season</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {statement.entries.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-6 text-center text-muted-foreground">
                    No money given or taken this season.
                  </TableCell>
                </TableRow>
              ) : (
                statement.entries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap">{formatDate(entry.date)}</TableCell>
                    <TableCell>{entry.description}</TableCell>
                    <TableCell className="text-right">
                      <BalanceText value={entry.amount} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </section>
  );
}

/** Cutting masters' season pay: the season's rates, every master, and one master's sheet. */
export function CuttingPayPage() {
  const view = useSeason();
  const { data: user } = useCurrentUser();
  const season = view?.season ?? null;
  const masters = useCuttingMasters(season?.id ?? null);
  const [picked, setPicked] = useState<string | null>(null);
  const selected =
    masters.data?.find((master) => master.karigar.id === picked)?.karigar.id ?? masters.data?.[0]?.karigar.id ?? null;
  const statement = useStatement(season?.id ?? null, selected);
  const editable =
    season?.status === "OPEN" && hasPermission(user, "seasons.manage") && hasPermission(user, "rates.manage");

  return (
    <RequirePermission permission="payments.view" title="Cutting pay">
      <Page
        title="Cutting pay"
        description="Cutting masters are paid by the season: the pieces they cut, counted once stitched, at each item's season rate. Choose the season at the top."
      >
        {!season ? (
          <section className="rounded-xl border border-dashed bg-card">
            <EmptyState
              icon={CalendarClock}
              title={view?.all ? "Choose a season" : "No season yet"}
              description={
                view?.all
                  ? "Cutting pay is worked out season by season. Pick one with the season switcher at the top."
                  : "Cutting pay is worked out season by season. Start a season first."
              }
              action={
                view?.all ? null : (
                  <Button render={<Link href="/seasons" />} nativeButton={false}>
                    Go to Seasons
                  </Button>
                )
              }
            />
          </section>
        ) : (
          <div className="grid gap-8">
            <Rates key={season.id} season={season} editable={editable} />

            <section aria-labelledby="masters" className="grid gap-3">
              <h2 id="masters" className="text-[15px] font-semibold">
                Cutting masters
              </h2>
              {masters.isError ? (
                <ErrorState
                  title="Could not load the cutting masters"
                  error={masters.error}
                  onRetry={() => void masters.refetch()}
                />
              ) : !masters.data ? (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {Array.from({ length: 2 }, (_, index) => (
                    <Skeleton key={index} className="h-24 rounded-xl" />
                  ))}
                </div>
              ) : masters.data.length === 0 ? (
                <section className="rounded-xl border border-dashed bg-card">
                  <EmptyState
                    icon={Scissors}
                    title="No cutting masters"
                    description="Add a person with the Cutting Master category on Staff & Karigar."
                  />
                </section>
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {masters.data.map((master) => (
                    <MasterButton
                      key={master.karigar.id}
                      master={master}
                      selected={master.karigar.id === selected}
                      onSelect={() => setPicked(master.karigar.id)}
                    />
                  ))}
                </ul>
              )}
            </section>

            {statement.isError ? (
              <ErrorState
                title="Could not load the statement"
                error={statement.error}
                onRetry={() => void statement.refetch()}
              />
            ) : statement.data ? (
              <StatementSheet statement={statement.data} />
            ) : selected ? (
              <Skeleton className="h-64 rounded-xl" />
            ) : null}
          </div>
        )}
      </Page>
    </RequirePermission>
  );
}
