"use client";

import {
  AlertTriangle,
  CalendarClock,
  ChartNoAxesColumn,
  Download,
  Info,
  Loader2,
  ReceiptText,
  Scissors,
  Search,
  Shirt,
  Tag,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Page } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate } from "@/features/fabric/lib/format";
import { BalanceText, balanceWord } from "@/features/payments/ledger";
import { KIND_LABEL } from "@/features/payments/payments.api";
import { karigarCode, moneyText } from "@/features/production/lib/format";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { ApiError } from "@/lib/api-client";
import { downloadServerCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";

import { seasonSlug, useSeason } from "./season-context";
import { Equation, initials, Pill, ProgressBar } from "./season-ui";
import {
  useCuttingMasters,
  useSeasonRates,
  useSetSeasonRate,
  useStatement,
  type MasterSummary,
  type Season,
  type SeasonRate,
  type Statement,
  type StatementTotals,
} from "./seasons.api";

// Cutting masters are paid by the season: for each item, the pieces they cut (C) are paid once
// stitched (S), at the item's season rate. Kharcha taken in the season comes off; what is left
// ("Nikla") is settled into their ledger when the season ends.

const n = (value: number) => value.toLocaleString("en-IN");

const sum = <T,>(rows: readonly T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);

/** Money as paisa, so sums of "12.50"-style strings add and compare exactly. */
const paisa = (value: string | number) => Math.round(Number(value) * 100);

/** Share of cut pieces stitched, 0–100 (rounded down, so 100% means every piece). */
const stitchedShare = (stitched: number, cut: number) => (cut > 0 ? Math.floor((stitched / cut) * 100) : 0);

const head = "h-9 text-xs whitespace-nowrap";

const signed = (value: string | number) => {
  const amount = Number(value);

  return `${amount < 0 ? "−" : ""}${moneyText(Math.abs(amount))}`;
};

type Account = Pick<StatementTotals, "opening" | "earned" | "kharcha" | "other" | "net">;

/** The account as a sum: opening + earned (± other) − kharcha = Nikla. */
function AccountEquation({ totals }: { totals: Account }) {
  const other = Number(totals.other);

  return (
    <Equation
      terms={[
        { label: "Opening balance", value: signed(totals.opening) },
        { op: "+", label: "Earned this season", value: moneyText(totals.earned) },
        ...(other !== 0
          ? [{ op: other > 0 ? ("+" as const) : ("−" as const), label: "Other entries", value: moneyText(Math.abs(other)) }]
          : []),
        { op: "−", label: "Kharcha taken", value: moneyText(totals.kharcha) },
      ]}
      result={{ label: `Nikla · ${balanceWord(totals.net)}`, value: signed(totals.net) }}
    />
  );
}

function Avatar({ name, size = "sm" }: { name: string; size?: "sm" | "lg" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-primary-soft font-semibold text-link",
        size === "lg" ? "size-11 text-sm" : "size-8 text-xs",
      )}
    >
      {initials(name)}
    </span>
  );
}

/** A compact figure: label, value, and a line under it. */
function Stat({
  label,
  value,
  hint,
  tone = "default",
  emphasis,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "default" | "warning";
  emphasis?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-0.5 rounded-lg px-3.5 py-3",
        emphasis ? "bg-primary text-primary-foreground" : "bg-surface-subtle",
      )}
    >
      <dt className={cn("truncate text-xs", emphasis ? "text-primary-foreground/75" : "text-muted-foreground")}>
        {label}
      </dt>
      <dd
        className={cn(
          "truncate text-lg leading-tight font-bold tracking-tight tabular-nums sm:text-xl",
          !emphasis && tone === "warning" && "text-warning",
        )}
      >
        {value}
      </dd>
      {hint ? (
        <dd className={cn("text-[11px]", emphasis ? "text-primary-foreground/75" : "text-muted-foreground")}>{hint}</dd>
      ) : null}
    </div>
  );
}

/** A white card with a compact title row. */
function Card({
  id,
  title,
  icon: Icon,
  description,
  action,
  flush,
  children,
}: {
  id: string;
  title: ReactNode;
  icon?: typeof Scissors;
  description?: ReactNode;
  action?: ReactNode;
  /** Body without padding (a table that runs edge to edge). */
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-title`} className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-xs">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {Icon ? (
            <span className="grid size-8 shrink-0 place-items-center rounded-md border bg-surface-subtle">
              <Icon className="size-4 text-muted-foreground" aria-hidden />
            </span>
          ) : null}
          <div className="min-w-0">
            <h2 id={`${id}-title`} className="text-sm font-semibold">
              {title}
            </h2>
            {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
          </div>
        </div>
        {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
      </header>
      <div className={cn(!flush && "p-4")}>{children}</div>
    </section>
  );
}

function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-warning/40 bg-warning-soft px-3.5 py-2.5 text-[13px]">
      <AlertTriangle className="size-4 shrink-0 text-warning" aria-hidden />
      <p className="min-w-0 flex-1">{children}</p>
      {action}
    </div>
  );
}

// ---------- overview ----------

/** The season's pay across every master, in one compact row of figures and the sum behind them. */
function Overview({ season, onSetRates }: { season: Season; onSetRates: () => void }) {
  const masters = useCuttingMasters(season.id);
  const rates = useSeasonRates(season.id);

  // The masters list below shows the error and the way to retry.
  if (masters.isError) return null;

  if (!masters.data) return <Skeleton className="h-44 rounded-xl" />;

  const rows = masters.data;
  const working = rows.filter((row) => row.items > 0);
  const cut = sum(rows, (row) => row.totals.cut);
  const stitched = sum(rows, (row) => row.totals.stitched);
  const pending = sum(rows, (row) => row.totals.pending);
  const share = stitchedShare(stitched, cut);
  const settled = working.filter((row) => row.settled).length;
  const missing = rates.data?.filter((row) => row.rate === null).length ?? 0;
  const money = (key: keyof Account) => sum(rows, (row) => paisa(row.totals[key])) / 100;
  const toPay = sum(rows, (row) => Math.max(0, paisa(row.totals.net))) / 100;
  const toReceive = sum(rows, (row) => Math.max(0, -paisa(row.totals.net))) / 100;
  const other = money("other");
  const open = season.status === "OPEN";

  return (
    <section aria-labelledby="overview-title" className="grid gap-3 rounded-xl border bg-card p-4 shadow-xs">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 items-center gap-2">
          <h2 id="overview-title" className="text-sm font-semibold">
            Season pay at a glance
          </h2>
          {open ? (
            <Pill tone="success" dot>
              Live
            </Pill>
          ) : (
            <Pill>Settled {formatDate(season.endDate!)}</Pill>
          )}
        </div>
        <p className="text-xs text-muted-foreground tabular-nums">
          {n(working.length)} of {n(rows.length)} {rows.length === 1 ? "master" : "masters"} cut this season
          {working.length > 0 ? ` · ${n(settled)} settled` : ""}
        </p>
      </header>

      {missing > 0 && open ? (
        <Notice
          action={
            <Button size="sm" variant="outline" onClick={onSetRates}>
              <Tag aria-hidden />
              Set rates
            </Button>
          }
        >
          <span className="font-semibold">
            {n(missing)} item {missing === 1 ? "rate is" : "rates are"} not set.
          </span>{" "}
          <span className="text-muted-foreground">Those pieces earn nothing until it is set.</span>
        </Notice>
      ) : null}

      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
        <Stat label="Pieces cut (C)" value={n(cut)} hint={`${n(working.length)} cutting masters`} />
        <Stat
          label="Stitched (S)"
          value={n(stitched)}
          hint={
            <span className="flex items-center gap-2 pt-0.5">
              <ProgressBar value={share} tone={share < 100 ? "warning" : "success"} />
              <span className="shrink-0 tabular-nums">{share}%</span>
            </span>
          }
        />
        <Stat
          label="Not stitched yet"
          value={n(pending)}
          tone={pending > 0 ? "warning" : "default"}
          hint={pending > 0 ? "Earns once stitched" : "Every cut piece stitched"}
        />
        <Stat
          label="Earned (S × rate)"
          value={moneyText(money("earned"))}
          hint={`Kharcha taken ${moneyText(money("kharcha"))}`}
        />
        <Stat
          emphasis
          label="Nikla · to pay"
          value={moneyText(toPay)}
          hint={
            toReceive > 0
              ? `${moneyText(toReceive)} to receive back`
              : open
                ? "Settled when the season ends"
                : "In their ledgers"
          }
        />
      </dl>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-surface-subtle px-3.5 py-2 text-xs text-muted-foreground tabular-nums">
        <span className="font-medium text-foreground">All masters:</span>
        <span>Opening {signed(money("opening"))}</span>
        <span aria-hidden>+</span>
        <span>Earned {moneyText(money("earned"))}</span>
        {other !== 0 ? (
          <>
            <span aria-hidden>{other > 0 ? "+" : "−"}</span>
            <span>Other {moneyText(Math.abs(other))}</span>
          </>
        ) : null}
        <span aria-hidden>−</span>
        <span>Kharcha {moneyText(money("kharcha"))}</span>
        <span aria-hidden>=</span>
        <span className="font-semibold text-foreground">Nikla {signed(money("net"))}</span>
      </p>
    </section>
  );
}

// ---------- masters + statement ----------

/** Every cutting master in a compact list that stays in view; choosing one opens their statement. */
function MastersList({
  masters,
  selected,
  onSelect,
}: {
  masters: MasterSummary[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const shown = masters.filter(
    (master) =>
      !term ||
      master.karigar.name.toLowerCase().includes(term) ||
      karigarCode(master.karigar.number).toLowerCase().includes(term),
  );

  return (
    <aside
      aria-labelledby="masters-title"
      className="flex max-h-[26rem] min-w-0 flex-col overflow-hidden rounded-xl border bg-card shadow-xs lg:sticky lg:top-20 lg:max-h-[min(40rem,calc(100dvh-6.5rem))]"
    >
      <header className="grid gap-2 border-b px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="masters-title" className="text-sm font-semibold">
            Cutting masters
          </h2>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
            {n(masters.length)}
          </span>
        </div>
        {masters.length > 5 ? (
          <InputGroup className="h-8">
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              aria-label="Search cutting masters"
              placeholder="Name or code"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </InputGroup>
        ) : null}
      </header>

      <ul aria-label="Cutting masters" className="grid min-h-0 gap-1 overflow-y-auto overscroll-contain p-1.5">
        {shown.length === 0 ? (
          <li className="px-3 py-6 text-center text-[13px] text-muted-foreground">
            No master matches “{search.trim()}”.
          </li>
        ) : (
          shown.map((master) => {
            const active = master.karigar.id === selected;
            const attention = !master.settled && master.missingRates.length > 0;

            return (
              <li key={master.karigar.id}>
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => onSelect(master.karigar.id)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active ? "bg-primary text-primary-foreground" : "hover:bg-muted",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold",
                      active ? "bg-primary-foreground/15 text-primary-foreground" : "bg-primary-soft text-link",
                    )}
                  >
                    {initials(master.karigar.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[13px] font-semibold">{master.karigar.name}</span>
                      {attention ? (
                        <AlertTriangle
                          className={cn("size-3.5 shrink-0", active ? "text-primary-foreground" : "text-warning")}
                          aria-label="Rate missing"
                        />
                      ) : null}
                    </span>
                    <span
                      className={cn(
                        "block truncate text-xs tabular-nums",
                        active ? "text-primary-foreground/75" : "text-muted-foreground",
                      )}
                    >
                      {master.items === 0
                        ? "No cutting this season"
                        : `C ${n(master.totals.cut)} · S ${n(master.totals.stitched)}${master.settled ? " · settled" : ""}`}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "shrink-0 text-[13px] font-semibold tabular-nums",
                      active
                        ? "text-primary-foreground"
                        : Number(master.totals.net) > 0
                          ? "text-success"
                          : Number(master.totals.net) < 0
                            ? "text-destructive"
                            : "text-muted-foreground",
                    )}
                  >
                    {signed(master.totals.net)}
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ul>
    </aside>
  );
}

const kindLabel = (entry: Statement["entries"][number]) =>
  entry.kindName ?? (KIND_LABEL as Record<string, string>)[entry.kind] ?? entry.kind;

/** Per item: pieces cut and stitched, the season rate and what it earned. */
function ItemsTable({ statement }: { statement: Statement }) {
  const { lines, totals } = statement;
  // Pieces paid differ from stitched only when the season paid unstitched pieces at the cut count.
  const paidAtCut = lines.some((line) => line.paid !== line.stitched);
  const columns = paidAtCut ? 7 : 6;

  return (
    <Card
      id="items"
      icon={Shirt}
      title="Pieces and pay by item"
      description={
        paidAtCut ? "Amount = pieces paid × the item's season rate" : "Amount = stitched (S) × the item's season rate"
      }
      action={
        <Pill>
          {n(lines.length)} {lines.length === 1 ? "item" : "items"}
        </Pill>
      }
      flush
    >
      <div className="overflow-x-auto">
        <Table>
          <TableHeader className="bg-surface-subtle">
            <TableRow>
              <TableHead className={cn(head, "pl-4")}>Item · lots</TableHead>
              <TableHead className={cn(head, "text-right")}>Cut (C)</TableHead>
              <TableHead className={cn(head, "text-right")}>Stitched (S)</TableHead>
              <TableHead className={cn(head, "text-right")}>Pending</TableHead>
              {paidAtCut ? <TableHead className={cn(head, "text-right")}>Paid</TableHead> : null}
              <TableHead className={cn(head, "text-right")}>Rate</TableHead>
              <TableHead className={cn(head, "pr-4 text-right")}>Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns} className="py-10 text-center text-[13px] text-muted-foreground">
                  Nothing cut by this master this season.
                </TableCell>
              </TableRow>
            ) : (
              lines.map((line) => {
                const lots = [...new Set(line.lots.map((lot) => lot.lotNumber))];

                return (
                  <TableRow key={line.articleId} className="text-[13px]">
                    <TableCell className="min-w-40 pl-4">
                      <span className="font-medium">{line.item}</span>
                      <span className="block max-w-56 truncate text-xs text-muted-foreground" title={lots.join(", ")}>
                        {lots.length === 0 ? "—" : `${lots.length === 1 ? "Lot" : `${n(lots.length)} lots`}: ${lots.join(", ")}`}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{n(line.cut)}</TableCell>
                    <TableCell className="text-right tabular-nums">{n(line.stitched)}</TableCell>
                    <TableCell
                      className={cn(
                        "text-right tabular-nums",
                        line.pending > 0 ? "font-medium text-warning" : "text-muted-foreground",
                      )}
                    >
                      {n(line.pending)}
                    </TableCell>
                    {paidAtCut ? <TableCell className="text-right tabular-nums">{n(line.paid)}</TableCell> : null}
                    <TableCell className="text-right tabular-nums">
                      {line.rate === null ? <Pill tone="warning">Not set</Pill> : moneyText(line.rate)}
                    </TableCell>
                    <TableCell className="pr-4 text-right font-semibold tabular-nums">{moneyText(line.amount)}</TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
          {lines.length > 0 ? (
            <TableFooter>
              <TableRow className="text-[13px] font-semibold">
                <TableCell className="pl-4">Total</TableCell>
                <TableCell className="text-right tabular-nums">{n(totals.cut)}</TableCell>
                <TableCell className="text-right tabular-nums">{n(totals.stitched)}</TableCell>
                <TableCell className={cn("text-right tabular-nums", totals.pending > 0 && "text-warning")}>
                  {n(totals.pending)}
                </TableCell>
                {paidAtCut ? (
                  <TableCell className="text-right tabular-nums">{n(sum(lines, (line) => line.paid))}</TableCell>
                ) : null}
                <TableCell />
                <TableCell className="pr-4 text-right tabular-nums">{moneyText(totals.earned)}</TableCell>
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </div>
    </Card>
  );
}

/** Money the master took (kharcha) and anything else posted to their account in the season. */
function MoneyTable({ statement }: { statement: Statement }) {
  const { entries, totals } = statement;
  // Kharcha is shown as a positive amount: those entries are negative (money out to the person).
  // (0 − x, not −x: no "−0.00" when there is none.)
  const kharcha =
    0 -
    sum(
      entries.filter((entry) => entry.taken),
      (entry) => paisa(entry.amount),
    );
  const other = sum(
    entries.filter((entry) => !entry.taken),
    (entry) => paisa(entry.amount),
  );
  // The entries are the season's own ledger rows: they must make up the kharcha and other above.
  const matches = kharcha === paisa(totals.kharcha) && other === paisa(totals.other);

  return (
    <Card
      id="money"
      icon={Wallet}
      title="Money given or taken this season"
      description="Payments, advances and expenses are kharcha; other entries add to or take from the account"
      action={
        <>
          <Pill tone="warning">Kharcha {moneyText(kharcha / 100)}</Pill>
          {other !== 0 ? <Pill tone="info">Other {signed(other / 100)}</Pill> : null}
        </>
      }
      flush
    >
      {!matches ? (
        <div className="border-b p-3">
          <Notice>
            <span className="font-semibold">These entries do not add up to the account above.</span>{" "}
            <span className="text-muted-foreground">
              The account uses the figures {statement.settled ? "saved when the season was settled" : "from the ledger"}.
              Check the person&apos;s ledger for entries changed since.
            </span>
          </Notice>
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader className="bg-surface-subtle">
            <TableRow>
              <TableHead className={cn(head, "w-28 pl-4")}>Date</TableHead>
              <TableHead className={cn(head, "w-36")}>Type</TableHead>
              <TableHead className={head}>Entry</TableHead>
              <TableHead className={cn(head, "pr-4 text-right")}>Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-[13px] text-muted-foreground">
                  No money given or taken this season.
                </TableCell>
              </TableRow>
            ) : (
              entries.map((entry) => (
                <TableRow key={entry.id} className="text-[13px]">
                  <TableCell className="pl-4 whitespace-nowrap tabular-nums">{formatDate(entry.date)}</TableCell>
                  <TableCell>
                    <Pill tone={entry.taken ? "warning" : "info"}>{kindLabel(entry)}</Pill>
                  </TableCell>
                  <TableCell className="max-w-80 truncate" title={entry.description}>
                    {entry.description}
                  </TableCell>
                  <TableCell className="pr-4 text-right">
                    <BalanceText value={entry.amount} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
          {entries.length > 1 ? (
            <TableFooter>
              <TableRow className="text-[13px] font-semibold">
                <TableCell colSpan={3} className="pl-4">
                  Total · {n(entries.length)} entries
                </TableCell>
                <TableCell className="pr-4 text-right">
                  <BalanceText value={sum(entries, (entry) => paisa(entry.amount)) / 100} />
                </TableCell>
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </div>
    </Card>
  );
}

/** The chosen master's season: who and when, the figures, the account, then items and money. */
function StatementView({ statement, onSetRates }: { statement: Statement; onSetRates?: () => void }) {
  const [exporting, setExporting] = useState(false);
  const { lines, totals, karigar } = statement;
  const share = stitchedShare(totals.stitched, totals.cut);
  // Earned is the sum of the item amounts; checked so a wrong sheet is never shown silently.
  const earnedMatches = sum(lines, (line) => paisa(line.amount)) === paisa(totals.earned);

  const exportCsv = async () => {
    setExporting(true);

    try {
      await downloadServerCsv(`/seasons/${statement.season.id}/cutting-pay/${karigar.id}/export`, {});
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : "Could not export.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="grid min-w-0 gap-4">
      <section aria-labelledby="statement-title" className="grid gap-4 rounded-xl border bg-card p-4 shadow-xs">
        <header className="flex flex-wrap items-center gap-3">
          <Avatar name={karigar.name} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 id="statement-title" className="flex flex-wrap items-center gap-2 text-base font-semibold">
              {karigar.name}
              {statement.settled ? (
                <Pill tone="success">Settled</Pill>
              ) : (
                <Pill tone="info" dot>
                  Live
                </Pill>
              )}
            </h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {karigarCode(karigar.number)} · {statement.season.name} ·{" "}
              <span className="whitespace-nowrap">
                {formatDate(statement.season.from)} – {formatDate(statement.season.to)}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              render={<Link href={`/karigar/payments?person=${karigar.id}`} />}
              nativeButton={false}
            >
              <ReceiptText aria-hidden />
              Ledger
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={exporting || lines.length === 0}
              onClick={() => void exportCsv()}
            >
              {exporting ? <Loader2 className="animate-spin" aria-hidden /> : <Download aria-hidden />}
              Export CSV
            </Button>
          </div>
        </header>

        {statement.missingRates.length > 0 ? (
          <Notice
            action={
              onSetRates ? (
                <Button size="sm" variant="outline" onClick={onSetRates}>
                  <Tag aria-hidden />
                  Set rates
                </Button>
              ) : null
            }
          >
            <span className="font-semibold">Rate not set for {statement.missingRates.join(", ")}.</span>{" "}
            <span className="text-muted-foreground">Those pieces earn nothing until it is set.</span>
          </Notice>
        ) : null}
        {!earnedMatches ? (
          <Notice>
            <span className="font-semibold">The items do not add up to the amount earned.</span>{" "}
            <span className="text-muted-foreground">Reload the page; if it stays, report it.</span>
          </Notice>
        ) : null}

        <dl className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
          <Stat
            label="Pieces cut (C)"
            value={n(totals.cut)}
            hint={`${n(lines.length)} ${lines.length === 1 ? "item" : "items"}`}
          />
          <Stat
            label="Stitched (S)"
            value={n(totals.stitched)}
            hint={
              <span className="flex items-center gap-2 pt-0.5">
                <ProgressBar value={share} tone={share < 100 ? "warning" : "success"} />
                <span className="shrink-0 tabular-nums">{share}%</span>
              </span>
            }
          />
          <Stat
            label="Not stitched yet"
            value={n(totals.pending)}
            tone={totals.pending > 0 ? "warning" : "default"}
            hint={totals.pending > 0 ? "Earns once stitched" : "Every cut piece stitched"}
          />
          <Stat label="Earned" value={moneyText(totals.earned)} hint="Stitched × season rate" />
        </dl>

        <div className="grid gap-2 border-t pt-4">
          <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">The account</h3>
          <AccountEquation totals={totals} />
          {statement.settled && statement.paidAtCut > 0 ? (
            <p className="text-xs text-muted-foreground">
              {n(statement.paidAtCut)} pieces not stitched by the end were paid at the cut count.
            </p>
          ) : null}
        </div>
      </section>

      <ItemsTable statement={statement} />
      <MoneyTable statement={statement} />
    </div>
  );
}

/** The masters list on the left (it stays in view), the chosen master's statement on the right. */
function Statements({ season, onSetRates }: { season: Season; onSetRates?: () => void }) {
  const masters = useCuttingMasters(season.id);
  const { filters, setFilters } = useUrlFilters(["master"]);
  const sheet = useRef<HTMLDivElement>(null);

  // The master in the link, else the first who cut this season, else the first.
  const selected =
    masters.data?.find((master) => master.karigar.id === filters.master)?.karigar.id ??
    masters.data?.find((master) => master.items > 0)?.karigar.id ??
    masters.data?.[0]?.karigar.id ??
    null;

  const statement = useStatement(season.id, selected);

  const select = (id: string) => {
    setFilters({ master: id });

    const element = sheet.current;

    if (!element) return;

    // Side by side, the statement is already in view unless the page was scrolled past its top.
    if (window.matchMedia("(min-width: 1024px)").matches && element.getBoundingClientRect().top >= 0) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    element.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  if (masters.isError) {
    return (
      <section className="rounded-xl border border-destructive/30 bg-card">
        <ErrorState
          title="Could not load the cutting masters"
          error={masters.error}
          onRetry={() => void masters.refetch()}
        />
      </section>
    );
  }

  if (!masters.data) {
    return (
      <div className="grid items-start gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <Skeleton className="h-96 rounded-xl" />
        <div className="grid gap-4">
          <Skeleton className="h-64 rounded-xl" />
          <Skeleton className="h-48 rounded-xl" />
        </div>
      </div>
    );
  }

  if (masters.data.length === 0) {
    return (
      <section className="rounded-xl border border-dashed bg-card">
        <EmptyState
          icon={Scissors}
          title="No cutting masters"
          description="Add a person with the Cutting Master category on Staff & Karigar."
          action={
            <Button render={<Link href="/karigar" />} nativeButton={false}>
              Staff &amp; Karigar
            </Button>
          }
        />
      </section>
    );
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[19rem_minmax(0,1fr)] xl:grid-cols-[21rem_minmax(0,1fr)]">
      <MastersList masters={masters.data} selected={selected} onSelect={select} />
      <div ref={sheet} className="min-w-0 scroll-mt-20">
        {statement.isError ? (
          <section className="rounded-xl border border-destructive/30 bg-card">
            <ErrorState
              title="Could not load the statement"
              error={statement.error}
              onRetry={() => void statement.refetch()}
            />
          </section>
        ) : statement.data && statement.data.karigar.id === selected ? (
          <StatementView statement={statement.data} onSetRates={onSetRates} />
        ) : (
          <div className="grid gap-4" aria-busy>
            <Skeleton className="h-72 rounded-xl" />
            <Skeleton className="h-48 rounded-xl" />
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- rates ----------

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
    <TableRow className="text-[13px]">
      <TableCell className="pl-4">
        <span className="font-medium">{row.item}</span>
        <span className="block text-xs text-muted-foreground">{row.code}</span>
      </TableCell>
      <TableCell className="text-right tabular-nums">{n(row.cut)}</TableCell>
      <TableCell className="w-48">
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
          <Pill tone="warning">Not set</Pill>
        ) : (
          <span className="tabular-nums">{moneyText(row.rate)}</span>
        )}
      </TableCell>
      <TableCell className="pr-4 text-right tabular-nums">
        {row.rate === null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          moneyText((paisa(row.rate) * row.cut) / 100)
        )}
      </TableCell>
    </TableRow>
  );
}

/** The season's cutting rate per item: the same for every cutting master. */
function Rates({ season, editable }: { season: Season; editable: boolean }) {
  const rates = useSeasonRates(season.id);
  const rows = rates.data ?? [];
  const set = rows.filter((row) => row.rate !== null);

  return (
    <Card
      id="rates"
      icon={Tag}
      title={`Season rates · ${season.name}`}
      description={
        editable
          ? "One rate per item, the same for every master. Type a rate and press Enter: it saves at once and the lots' cutting cost follows it."
          : season.status === "OPEN"
            ? "Only someone who manages seasons and rates can change them."
            : "The season has ended; its rates are fixed."
      }
      action={
        rows.length > 0 ? (
          <Pill tone={set.length < rows.length ? "warning" : "success"}>
            {n(set.length)} of {n(rows.length)} set
          </Pill>
        ) : null
      }
      flush
    >
      {rates.isError ? (
        <ErrorState title="Could not load the rates" error={rates.error} onRetry={() => void rates.refetch()} />
      ) : !rates.data ? (
        <div className="p-4">
          <Skeleton className="h-32" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Tag}
          title="No items to rate yet"
          description="Items appear here once a cutting master finalizes a cutting in this season."
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-surface-subtle">
              <TableRow>
                <TableHead className={cn(head, "pl-4")}>Item</TableHead>
                <TableHead className={cn(head, "text-right")}>Pieces cut</TableHead>
                <TableHead className={head}>Rate per piece</TableHead>
                <TableHead className={cn(head, "pr-4 text-right")}>At the cut count</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <RateRow key={`${row.articleId}-${row.rate}`} seasonId={season.id} row={row} editable={editable} />
              ))}
            </TableBody>
            {rows.length > 1 ? (
              <TableFooter>
                <TableRow className="text-[13px] font-semibold">
                  <TableCell className="pl-4">Total</TableCell>
                  <TableCell className="text-right tabular-nums">{n(sum(rows, (row) => row.cut))}</TableCell>
                  <TableCell />
                  <TableCell className="pr-4 text-right tabular-nums">
                    {moneyText(sum(set, (row) => paisa(row.rate ?? 0) * row.cut) / 100)}
                  </TableCell>
                </TableRow>
              </TableFooter>
            ) : null}
          </Table>
        </div>
      )}
    </Card>
  );
}

/** The three steps of season pay, folded away so the figures come first. */
function HowItWorks({ season }: { season: Season }) {
  return (
    <details className="group rounded-xl border bg-card px-4 py-3 text-[13px] shadow-xs">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <Info className="size-4 text-muted-foreground" aria-hidden />
        How season pay works
        <span className="ml-auto text-xs text-muted-foreground group-open:hidden">Show</span>
        <span className="ml-auto hidden text-xs text-muted-foreground group-open:inline">Hide</span>
      </summary>
      <ol className="mt-3 grid gap-3 text-muted-foreground sm:grid-cols-3">
        <li>
          <span className="font-semibold text-foreground">1. Set the season rates.</span> One rate per item, the same
          for every cutting master.
        </li>
        <li>
          <span className="font-semibold text-foreground">2. Pieces are paid once stitched.</span> Cut (C) pieces earn
          when stitched (S); kharcha taken comes off.
        </li>
        <li>
          <span className="font-semibold text-foreground">3. Settled when the season ends.</span>{" "}
          {season.status === "OPEN"
            ? "Ending the season posts each master's Nikla into their ledger."
            : `Posted into the ledgers on ${formatDate(season.endDate!)}.`}
        </li>
      </ol>
    </details>
  );
}

/** Cutting masters' season pay: the figures at a glance, then masters and a statement, or the rates. */
export function CuttingPayPage() {
  const view = useSeason();
  const { data: user } = useCurrentUser();
  const season = view?.season ?? null;
  const { filters, setFilters } = useUrlFilters(["tab"]);
  const tab = filters.tab === "rates" ? "rates" : "statements";

  const editable =
    season?.status === "OPEN" && hasPermission(user, "seasons.manage") && hasPermission(user, "rates.manage");
  const toRates = () => setFilters({ tab: "rates" });

  return (
    <RequirePermission permission="payments.view" title="Cutting pay">
      <Page
        title="Cutting pay"
        description={
          season ? (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                {season.name} · {formatDate(season.startDate)} – {season.endDate ? formatDate(season.endDate) : "today"}
              </span>
              {season.status === "OPEN" ? (
                <Pill tone="success" dot>
                  Open
                </Pill>
              ) : (
                <Pill>Ended</Pill>
              )}
            </span>
          ) : (
            "Cutting masters are paid by the season."
          )
        }
        actions={
          season ? (
            <Button variant="outline" render={<Link href={`/seasons/${season.id}`} />} nativeButton={false}>
              <ChartNoAxesColumn aria-hidden />
              Season summary
            </Button>
          ) : null
        }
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
          <div key={seasonSlug(season)} className="grid gap-4">
            <Overview season={season} onSetRates={toRates} />
            <SegmentedControl
              aria-label="Show"
              className="w-fit max-w-full"
              value={tab}
              onValueChange={(value) => setFilters({ tab: value === "statements" ? "" : value })}
              options={[
                { value: "statements", label: "Masters & statements" },
                { value: "rates", label: "Season rates" },
              ]}
            />
            {tab === "rates" ? (
              <Rates season={season} editable={editable} />
            ) : (
              <Statements season={season} onSetRates={editable ? toRates : undefined} />
            )}
            <HowItWorks season={season} />
          </div>
        )}
      </Page>
    </RequirePermission>
  );
}
