"use client";

import { Building2, Check, Factory, Loader2, Pencil, ShieldCheck, Wallet, X } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { toast } from "sonner";

import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { Page } from "@/components/page-header";
import { EmptyState } from "@/components/states";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { formatDate } from "@/features/fabric/lib/format";
import { useAllMoneyKinds, useUpdateMoneyKind, type MoneyKind } from "@/features/payments/payments.api";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import { useNextLotNumber, useSaveSettings, useSettings, type Settings, type SettingsInput } from "./settings.api";

const PATTERNS = ["LOT-{seq}", "L-{seq}", "L-{year}-{seq}", "LOT{seq}"];

type Tab = "company" | "production" | "approvals" | "money";

/** Text field values as typed; numbers as text so a blank stays blank. */
interface Draft {
  companyName: string;
  address: string;
  phone: string;
  defaultReorderLevel: string;
  lotNumberPattern: string;
  approveAdjustments: boolean;
  approveReversals: boolean;
}

/** Which tab each saved field lives on, to mark tabs with unsaved changes or errors. */
const TAB_OF: Record<keyof Draft, Tab> = {
  companyName: "company",
  address: "company",
  phone: "company",
  defaultReorderLevel: "production",
  lotNumberPattern: "production",
  approveAdjustments: "approvals",
  approveReversals: "approvals",
};

const draftOf = (settings: Settings): Draft => ({
  companyName: settings.companyName,
  address: settings.address ?? "",
  phone: settings.phone ?? "",
  defaultReorderLevel: settings.defaultReorderLevel === null ? "" : String(settings.defaultReorderLevel),
  lotNumberPattern: settings.lotNumberPattern,
  approveAdjustments: settings.approveAdjustments,
  approveReversals: settings.approveReversals,
});

const inputOf = (draft: Draft): SettingsInput => ({
  companyName: draft.companyName.trim(),
  address: draft.address.trim() || null,
  phone: draft.phone.trim() || null,
  defaultReorderLevel: draft.defaultReorderLevel.trim() ? Number(draft.defaultReorderLevel) : null,
  lotNumberPattern: draft.lotNumberPattern.trim(),
  approveAdjustments: draft.approveAdjustments,
  approveReversals: draft.approveReversals,
});

function patternError(pattern: string): string | undefined {
  if (!pattern.trim()) return "Enter a pattern, e.g. LOT-{seq}.";

  if (!pattern.includes("{seq}")) return "Include {seq}, the running number.";

  if (/\{(?!seq\}|year\})/.test(pattern)) return "Only {seq} and {year} can be used.";

  return undefined;
}

/** One titled block of settings: heading row on top, fields below. */
function Card({
  title,
  description,
  children,
  flush = false,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  /** Body without padding, for tables and lists that run edge to edge. */
  flush?: boolean;
}) {
  return (
    <section className="overflow-hidden rounded-lg border bg-card">
      <header className="border-b px-4 py-3.5 sm:px-5">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>
      </header>
      <div className={flush ? undefined : "p-4 sm:p-5"}>{children}</div>
    </section>
  );
}

function RuleRow({
  id,
  title,
  description,
  checked,
  onChange,
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <li className="flex items-start justify-between gap-6 px-4 py-4 sm:px-5">
      <label htmlFor={id} className="grid gap-0.5 text-[13px]">
        <span className="flex items-center gap-2 font-medium">
          {title}
          <StatusChip tone={checked ? "success" : "neutral"}>{checked ? "On" : "Off"}</StatusChip>
        </span>
        <span className="text-muted-foreground">{description}</span>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={(value) => onChange(value === true)} className="mt-0.5" />
    </li>
  );
}

/** Kinds of money entry the business added in Record money: rename or hide them. */
function MoneyKinds() {
  const kinds = useAllMoneyKinds(true);
  const update = useUpdateMoneyKind();
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async (kind: MoneyKind, change: { name?: string; active?: boolean }) => {
    setError(null);

    if (change.name !== undefined && change.name.length < 2) return setError("A name needs at least 2 characters.");

    try {
      await update.mutateAsync({ id: kind.id, ...change });
      setEditing(null);
      toast.success(
        change.active === undefined
          ? `Renamed to ${change.name}.`
          : `${kind.name} ${change.active ? "shown again" : "hidden"} in Record money.`,
      );
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save.");
    }
  };

  const head = "text-[11px] tracking-wider uppercase";
  const shown = kinds.data?.filter((kind) => kind.active).length ?? 0;

  return (
    <Card
      title="Kinds of money entry"
      description="Kinds added in Record money (e.g. Bonus, Fine). Rename them, or hide ones no longer used. Changes save at once."
      flush
    >
      {error ? <FormAlert className="m-4">{error}</FormAlert> : null}
      {kinds.isLoading ? (
        <div className="grid gap-2 p-4" aria-busy>
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-10" />
          ))}
        </div>
      ) : !kinds.data?.length ? (
        <EmptyState
          icon={Wallet}
          title="No kinds added yet"
          description="Type a new kind in Payments → Record money → What is it? and it appears here."
        />
      ) : (
        <>
          <Table className="min-w-[620px] text-[13px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={head}>Name</TableHead>
                <TableHead className={head}>Balance</TableHead>
                <TableHead className={head}>Cash / bank</TableHead>
                <TableHead className={head}>Shown in Record money</TableHead>
                <TableHead className="w-24" aria-label="Actions" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {kinds.data.map((kind) => (
                <TableRow key={kind.id} className={cn(!kind.active && "text-muted-foreground")}>
                  <TableCell className="py-2.5">
                    {editing?.id === kind.id ? (
                      // Not a <form>: this table sits inside the settings form, and nested forms submit the outer one.
                      <div className="flex items-center gap-1.5">
                        <Input
                          aria-label={`New name for ${kind.name}`}
                          className="h-8 w-52"
                          maxLength={40}
                          value={editing.name}
                          onChange={(event) => setEditing({ id: kind.id, name: event.target.value })}
                          onKeyDown={(event) => {
                            if (event.key === "Escape") setEditing(null);

                            if (event.key === "Enter") {
                              event.preventDefault();
                              void save(kind, { name: editing.name.trim() });
                            }
                          }}
                          autoFocus
                        />
                        <Button
                          type="button"
                          size="icon-sm"
                          aria-label="Save name"
                          disabled={update.isPending}
                          onClick={() => void save(kind, { name: editing.name.trim() })}
                        >
                          {update.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label="Cancel"
                          onClick={() => setEditing(null)}
                        >
                          <X aria-hidden />
                        </Button>
                      </div>
                    ) : (
                      <span className="font-medium">{kind.name}</span>
                    )}
                  </TableCell>
                  <TableCell className="py-2.5">
                    <StatusChip tone={kind.sign > 0 ? "success" : "danger"}>
                      {kind.sign > 0 ? "+ Adds" : "− Takes"}
                    </StatusChip>
                  </TableCell>
                  <TableCell className="py-2.5">{kind.movesMoney ? "Yes" : "No"}</TableCell>
                  <TableCell className="py-2.5">
                    <label className="inline-flex items-center gap-2.5">
                      <Switch
                        checked={kind.active}
                        aria-label={`Show ${kind.name} in Record money`}
                        disabled={update.isPending}
                        onCheckedChange={(value) => void save(kind, { active: value === true })}
                      />
                      <span className="text-xs">{kind.active ? "Shown" : "Hidden"}</span>
                    </label>
                  </TableCell>
                  <TableCell className="py-2.5 text-right">
                    {editing?.id !== kind.id ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        className="text-muted-foreground"
                        onClick={() => setEditing({ id: kind.id, name: kind.name })}
                      >
                        <Pencil aria-hidden />
                        Rename
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="border-t px-4 py-3 text-xs text-muted-foreground sm:px-5">
            {shown} of {kinds.data.length} shown. Whether a kind adds or takes never changes: entries already made
            depend on it.
          </p>
        </>
      )}
    </Card>
  );
}

function SettingsForm({ settings, canMoney }: { settings: Settings; canMoney: boolean }) {
  const save = useSaveSettings();
  const url = useUrlFilters(["tab"]);
  const tabs: { value: Tab; label: string; icon: typeof Building2 }[] = [
    { value: "company", label: "Company", icon: Building2 },
    { value: "production", label: "Production", icon: Factory },
    { value: "approvals", label: "Approvals", icon: ShieldCheck },
    ...(canMoney ? [{ value: "money" as const, label: "Money entries", icon: Wallet }] : []),
  ];
  const tab: Tab = tabs.some((item) => item.value === url.filters.tab) ? (url.filters.tab as Tab) : "company";
  const [draft, setDraft] = useState<Draft>(() => draftOf(settings));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const deferredPattern = useDeferredValue(draft.lotNumberPattern.trim());
  const patternProblem = patternError(draft.lotNumberPattern);
  const nextLot = useNextLotNumber(deferredPattern, !patternError(deferredPattern));
  const saved = draftOf(settings);
  const changed = (Object.keys(draft) as (keyof Draft)[]).filter(
    (key) => JSON.stringify(inputOf({ ...saved, [key]: draft[key] })) !== JSON.stringify(inputOf(saved)),
  );
  const dirty = changed.length > 0;
  const changedTabs = new Set(changed.map((key) => TAB_OF[key]));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const next: Record<string, string> = {};

    if (!draft.companyName.trim()) next.companyName = "Enter the company name.";

    if (patternProblem) next.lotNumberPattern = patternProblem;

    if (draft.defaultReorderLevel.trim() && !(Number(draft.defaultReorderLevel) >= 0)) {
      next.defaultReorderLevel = "Enter 0 or more, or leave blank.";
    }

    setErrors(next);

    const firstBad = Object.keys(next)[0] as keyof Draft | undefined;

    // Show the tab holding the first problem, so the error is never out of sight.
    if (firstBad) return url.setFilters({ tab: TAB_OF[firstBad] === "company" ? "" : TAB_OF[firstBad] });

    try {
      const result = await save.mutateAsync(inputOf(draft));

      setDraft(draftOf(result));
      toast.success("Settings saved.");
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;

      setErrors(
        Object.fromEntries(Object.entries(apiError?.details ?? {}).map(([key, value]) => [key, value[0] ?? ""])),
      );
      setFormError(apiError?.message ?? "Could not save the settings.");
    }
  };

  const nextLotText = patternProblem ? "—" : nextLot.isFetching && !nextLot.data ? "…" : (nextLot.data ?? "—");

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-5">
      <Tabs value={tab} onValueChange={(value) => url.setFilters({ tab: value === "company" ? "" : String(value) })}>
        <TabsList>
          {tabs.map(({ value, label, icon: Icon }) => (
            <TabsTrigger key={value} value={value}>
              <Icon aria-hidden />
              {label}
              {changedTabs.has(value) ? (
                <span className="size-1.5 rounded-full bg-warning" aria-label="unsaved changes" />
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {formError ? <FormAlert>{formError}</FormAlert> : null}

      <div className="grid max-w-4xl gap-5">
        {tab === "company" ? (
          <Card title="Company details" description="Printed at the top of reports and challans.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="company-name" label="Company name" error={errors.companyName} className="sm:col-span-2">
                <Input
                  {...fieldProps("company-name", errors.companyName)}
                  maxLength={120}
                  value={draft.companyName}
                  onChange={(event) => set("companyName", event.target.value)}
                />
              </Field>
              <Field id="company-address" label="Address" description="Optional" className="sm:col-span-2">
                <Textarea
                  id="company-address"
                  rows={2}
                  maxLength={300}
                  placeholder="Street, city"
                  value={draft.address}
                  onChange={(event) => set("address", event.target.value)}
                />
              </Field>
              <Field id="company-phone" label="Phone" description="Optional">
                <Input
                  id="company-phone"
                  type="tel"
                  maxLength={40}
                  value={draft.phone}
                  onChange={(event) => set("phone", event.target.value)}
                />
              </Field>
            </div>
          </Card>
        ) : null}

        {tab === "production" ? (
          <>
            <Card
              title="Lot numbering"
              description="Suggests the next lot number in the cutting form. People can still type any number."
            >
              <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_220px]">
                <div className="grid content-start gap-4">
                  <Field
                    id="lot-pattern"
                    label="Pattern"
                    error={errors.lotNumberPattern ?? patternProblem}
                    description="{seq} is the running number, {year} the current year."
                  >
                    <Input
                      {...fieldProps("lot-pattern", errors.lotNumberPattern ?? patternProblem)}
                      className="max-w-64 font-mono"
                      maxLength={30}
                      value={draft.lotNumberPattern}
                      onChange={(event) => set("lotNumberPattern", event.target.value)}
                    />
                  </Field>
                  <div className="grid gap-1.5">
                    <span className="text-xs text-muted-foreground">Common patterns</span>
                    <div className="flex flex-wrap gap-2">
                      {PATTERNS.map((pattern) => (
                        <Button
                          key={pattern}
                          type="button"
                          size="sm"
                          variant={draft.lotNumberPattern === pattern ? "secondary" : "outline"}
                          aria-pressed={draft.lotNumberPattern === pattern}
                          className="font-mono"
                          onClick={() => set("lotNumberPattern", pattern)}
                        >
                          {pattern}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="grid content-start gap-1 rounded-lg border bg-muted/40 p-4" aria-live="polite">
                  <span className="text-xs font-medium text-muted-foreground">Next lot would be</span>
                  <span className="truncate font-mono text-xl font-semibold">{nextLotText}</span>
                  <span className="text-xs text-muted-foreground">
                    Continues after the highest number used, so none is reused.
                  </span>
                </div>
              </div>
            </Card>

            <Card title="Stock alerts" description="Low-stock alerts on the dashboard and the fabric pages.">
              <Field
                id="default-reorder"
                label="Default reorder level"
                error={errors.defaultReorderLevel}
                description="Given to new fabrics when none is typed. Each fabric can change its own."
              >
                <InputGroup className="max-w-48">
                  <InputGroupInput
                    {...fieldProps("default-reorder", errors.defaultReorderLevel)}
                    inputMode="decimal"
                    placeholder="Not set"
                    className="tabular-nums"
                    value={draft.defaultReorderLevel}
                    onChange={(event) => set("defaultReorderLevel", event.target.value)}
                  />
                  <InputGroupAddon align="inline-end">
                    <InputGroupText>kg / m</InputGroupText>
                  </InputGroupAddon>
                </InputGroup>
              </Field>
            </Card>
          </>
        ) : null}

        {tab === "approvals" ? (
          <Card
            title="Approval rules"
            description="When a rule is on, these corrections become requests that an approver accepts in Approvals. The Owner's own corrections always go straight through."
            flush
          >
            <ul className="divide-y">
              <RuleRow
                id="rule-reversals"
                title="Reversals need approval"
                description="Reversing a posted purchase, cutting, stitching issue or receipt, packing entry, dispatch or payment."
                checked={draft.approveReversals}
                onChange={(value) => set("approveReversals", value)}
              />
              <RuleRow
                id="rule-adjustments"
                title="Stock adjustments need approval"
                description="Fabric stock corrections and godown count corrections."
                checked={draft.approveAdjustments}
                onChange={(value) => set("approveAdjustments", value)}
              />
            </ul>
          </Card>
        ) : null}

        {tab === "money" && canMoney ? <MoneyKinds /> : null}
      </div>

      {tab !== "money" || dirty ? (
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 xl:-mx-7 xl:px-7">
          <p className={cn("text-xs", dirty ? "font-medium text-warning" : "text-muted-foreground")}>
            {dirty
              ? `Unsaved changes in ${[...changedTabs].map((value) => tabs.find((item) => item.value === value)?.label).join(", ")}.`
              : settings.updatedBy
                ? `Last changed by ${settings.updatedBy} on ${formatDate(settings.updatedAt.slice(0, 10))}.`
                : "No changes yet."}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!dirty || save.isPending}
              onClick={() => {
                setDraft(saved);
                setErrors({});
              }}
            >
              Discard
            </Button>
            <Button type="submit" disabled={!dirty || save.isPending}>
              {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Save settings
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}

export function SettingsPage() {
  const settings = useSettings();
  const { data: user } = useCurrentUser();

  return (
    <RequirePermission permission="settings.manage" title="Settings">
      <Page
        title="Settings"
        description="Company details, lot numbering, stock alerts, approval rules and money entries."
      >
        {settings.data ? (
          <SettingsForm
            key={settings.data.updatedAt}
            settings={settings.data}
            canMoney={hasPermission(user, "payments.manage")}
          />
        ) : settings.isError ? (
          <FormAlert>Could not load the settings. Reload the page.</FormAlert>
        ) : (
          <div className="grid max-w-4xl gap-4" aria-busy>
            <Skeleton className="h-10 w-96 max-w-full" />
            <Skeleton className="h-64" />
          </div>
        )}
      </Page>
    </RequirePermission>
  );
}
