"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Archive, ArchiveRestore, Loader2, Plus, UserRound, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Controller, useForm, useWatch, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { DataTable, useDataTableState, type DataColumn } from "@/components/data-table/data-table";
import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RowMenuItems } from "@/components/row-menu";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { UsersPanel } from "@/features/users/components/users-table";
import {
  emptyLogin,
  LoginFields,
  LoginHandover,
  loginPayload,
  loginValuesSchema,
  type LoginValues,
} from "@/features/users/components/login-fields";
import { useSeason } from "@/features/seasons/season-context";
import { useRoleCatalog, useUsers } from "@/features/users/hooks/use-users";
import type { CreatedLogin } from "@/features/users/types/user.types";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { ApiError } from "@/lib/api-client";
import { applyServerError } from "@/lib/form-errors";

import { productionApi } from "../api/production.api";
import { useKarigars, useSaveKarigar, useSetKarigarActive, useSetSeasonMembership } from "../hooks/use-production";
import { CATEGORY_LABEL, karigarCode, moneyText, PAY_MODE_LABEL, PAY_UNIT } from "../lib/format";
import {
  KARIGAR_CATEGORIES,
  type DuplicateCandidate,
  type Karigar,
  type KarigarCategory,
  type PayMode,
  type SeasonStatus,
} from "../types/production.types";
import { ProductionPage } from "./production-pages";

// SAFETY: the label map is a total Record over the union, so its keys are exactly the union members.
const CATEGORIES = KARIGAR_CATEGORIES;

// SAFETY: the label map is a total Record over the union, so its keys are exactly the union members.
const PAY_MODES = Object.keys(PAY_MODE_LABEL) as PayMode[];

// Season pay is for cutting masters only, and they always have it: it is not offered as a choice.
const CHOOSABLE_PAY_MODES = PAY_MODES.filter((mode) => mode !== "SEASONAL");

const schema = z
  .object({
    name: z.string().trim().min(1, "Name is required.").max(100),
    phone: z
      .string()
      .trim()
      .max(20, "Keep the phone under 20 characters.")
      .regex(/^$|^\+?[\d\s()-]{7,}$/, "Enter a phone number, digits only."),
    category: z.enum(KARIGAR_CATEGORIES),
    payMode: z.enum(["PER_PIECE", "PER_PALA", "PER_KG", "FIXED_JOB", "SALARY", "SEASONAL"]),
    payRate: z.number({ invalid_type_error: "Enter the rate." }).min(0, "Rate cannot be negative."),
    active: z.boolean(),
    notes: z.string().trim().max(500),
    /** NONE: no login · NEW: create one now · EXISTING: link a login that already exists. */
    loginChoice: z.enum(["NONE", "NEW", "EXISTING"]),
    /** The linked login (EXISTING); "" = none chosen yet. */
    userId: z.string(),
    login: z.custom<LoginValues>(),
  })
  .superRefine((values, ctx) => {
    if (values.loginChoice === "EXISTING" && !values.userId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["userId"],
        message: "Choose a login, or pick No login.",
      });
    }
    if (values.loginChoice !== "NEW") return;
    const result = loginValuesSchema.safeParse(values.login);
    if (!result.success) {
      for (const issue of result.error.issues) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: issue.message,
          path: ["login", ...issue.path],
        });
      }
    }
  });

type Values = z.infer<typeof schema>;

/** The login role a person usually gets: their category is a job role ("Other" logs in as a Karigar). */
const defaultRole = (category: KarigarCategory) => (category === "OTHER" ? "KARIGAR" : category);

const LOGIN_CHOICES = [
  { value: "NONE", label: "No login" },
  { value: "NEW", label: "Create login" },
  { value: "EXISTING", label: "Link existing" },
] as const;

function loginLabel(login: { name: string; email: string | null; phone: string | null }) {
  return [login.name, login.email ?? login.phone].filter(Boolean).join(" · ");
}

function SectionHeading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h3 id={id} className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </h3>
  );
}

const SEASON_STATUS_LABEL: Record<SeasonStatus, string> = {
  ACTIVE: "Active",
  ARCHIVED: "Archived",
  NOT_ENROLLED: "Not enrolled",
};

const MATCH_LABEL: Record<DuplicateCandidate["match"], string> = {
  EXACT_NAME: "Same name",
  EXACT_PHONE: "Same phone",
  SIMILAR: "Similar name",
};

/** A person's place on the season being shown; before any season, simply active or not. */
function rosterState(person: { seasonStatus: SeasonStatus | null; active: boolean }) {
  return {
    on: person.seasonStatus ? person.seasonStatus === "ACTIVE" : person.active,
    label: person.seasonStatus ? SEASON_STATUS_LABEL[person.seasonStatus] : person.active ? "Active" : "Inactive",
  };
}

/** Archives or restores a person: in a season when there is one, otherwise by their active flag. */
function useRosterChange() {
  const setMembership = useSetSeasonMembership();
  const setActive = useSetKarigarActive();

  return async (
    person: { id: string; name: string },
    status: "ACTIVE" | "ARCHIVED",
    season: { id: string; name: string } | null,
    reason?: string,
  ): Promise<boolean> => {
    try {
      if (season) await setMembership.mutateAsync({ id: person.id, seasonId: season.id, status, reason });
      else await setActive.mutateAsync({ id: person.id, active: status === "ACTIVE" });

      const where = season ? ` ${status === "ACTIVE" ? "to" : "for"} ${season.name}` : "";

      toast.success(`${person.name} ${status === "ACTIVE" ? "restored" : "archived"}${where}.`);

      return true;
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not change the status.");

      return false;
    }
  };
}

/** People already on file who may be the one being added: use one of them, or say this is someone else. */
function DuplicateMatches({
  matches,
  busy,
  onUse,
  onBack,
  onDistinct,
}: {
  matches: DuplicateCandidate[];
  busy: boolean;
  onUse: (match: DuplicateCandidate) => void;
  onBack: () => void;
  onDistinct: () => void;
}) {
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Someone like this is already on file. Use that person so their worker number, login and ledger stay together.
      </p>
      <ul className="grid gap-2">
        {matches.map((match) => {
          const state = rosterState(match);

          return (
            <li key={match.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {match.name} <span className="font-normal text-muted-foreground">{match.code}</span>
                </p>
                <p className="text-[13px] text-muted-foreground">
                  {CATEGORY_LABEL[match.category]}
                  {match.phone ? ` · ${match.phone}` : ""}
                </p>
              </div>
              <StatusChip tone={match.match === "SIMILAR" ? "neutral" : "warning"}>{MATCH_LABEL[match.match]}</StatusChip>
              <StatusChip tone={state.on ? "success" : "neutral"}>{state.label}</StatusChip>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onUse(match)}>
                {state.on ? "Use this person" : "Restore"}
              </Button>
            </li>
          );
        })}
      </ul>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button type="button" disabled={busy} onClick={onDistinct}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Add as a different person
        </Button>
      </DialogFooter>
    </div>
  );
}

function KarigarDialog({ karigar, onOpenChange }: { karigar?: Karigar; onOpenChange: (open: boolean) => void }) {
  const save = useSaveKarigar();
  const changeRoster = useRosterChange();
  const openSeason = useSeason()?.current ?? null;
  // People who may be the one being added; shown before a new person is saved.
  const [matches, setMatches] = useState<DuplicateCandidate[] | null>(null);

  const { data: user } = useCurrentUser();
  // Logins (new or linked) let the person sign in; only user managers may make or link them.
  const canLink = hasPermission(user, "users.manage");
  // Without See prices & costs the rate is neither shown nor sent: the person keeps theirs.
  const canSeeRate = hasPermission(user, "costing.view");
  const logins = useUsers(canLink);
  const roles = useRoleCatalog(canLink);
  const [handover, setHandover] = useState<{
    login: CreatedLogin;
    values: LoginValues;
    name: string;
  } | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: karigar?.name ?? "",
      phone: karigar?.phone ?? "",
      category: karigar?.category ?? "KARIGAR",
      payMode: karigar?.payMode ?? "PER_PIECE",
      payRate: karigar?.payRate ?? 0,
      active: karigar?.active ?? true,
      notes: karigar?.notes ?? "",
      loginChoice: karigar?.user ? "EXISTING" : "NONE",
      userId: karigar?.user?.id ?? "",
      login: emptyLogin(),
    },
  });

  const { errors, isSubmitting } = form.formState;
  const payMode = useWatch({ control: form.control, name: "payMode" });
  const seasonal = useWatch({ control: form.control, name: "category" }) === "CUTTING_MASTER";
  const loginChoice = useWatch({ control: form.control, name: "loginChoice" });
  const unit = PAY_UNIT[payMode];
  // A person who already has a login can only keep, change or remove the link here.
  const choices = karigar?.user ? LOGIN_CHOICES.filter((choice) => choice.value !== "NEW") : LOGIN_CHOICES;
  // Each login belongs to one person: offer free logins plus this person's current one.
  const linkable = (logins.data ?? []).filter((login) => login.id === karigar?.user?.id || !login.linkedTo);

  const chooseLogin = (next: Values["loginChoice"]) => {
    form.setValue("loginChoice", next);
    form.clearErrors(["login", "userId"]);

    if (next === "NEW") {
      const { phone, category } = form.getValues();
      const roleKey = defaultRole(category);
      const assignable = roles.data?.roles.some((role) => role.key === roleKey && role.assignable);
      form.setValue("login", emptyLogin(phone, assignable ? roleKey : ""));
    }
  };

  /** `distinct`: the user saw the matches and said this is someone else. */
  const saveValues = async (values: Values, distinct: boolean) => {
    try {
      if (!karigar && !distinct) {
        // The server refuses an exact match anyway; a failed lookup just skips the early hint.
        const found = await productionApi.duplicateCandidates(values.name, values.phone || null).catch(() => []);

        if (found.length > 0) {
          setMatches(found);

          return;
        }
      }

      const { userId, login, loginChoice: choice, payRate, ...rest } = values;
      // Cutting masters are always on season pay; anyone moved off it starts per piece.
      const mode = seasonal ? "SEASONAL" : values.payMode === "SEASONAL" ? "PER_PIECE" : values.payMode;
      const saved = await save.mutateAsync({
        id: karigar?.id,
        ...rest,
        ...(distinct ? { confirmDistinct: true } : {}),
        payMode: mode,
        ...(canSeeRate ? { payRate: mode === "SALARY" || mode === "SEASONAL" ? 0 : payRate } : {}),
        phone: values.phone || null,
        notes: values.notes || null,
        ...(canLink && choice === "NEW" ? { login: loginPayload(login) } : {}),
        ...(canLink && choice === "EXISTING" ? { userId: userId || null } : {}),
        ...(canLink && choice === "NONE" ? { userId: null } : {}),
      });

      toast.success(`${saved.karigar.name} saved.`);

      if (saved.login)
        setHandover({
          login: saved.login,
          values: login,
          name: saved.karigar.name,
        });
      else onOpenChange(false);
    } catch (error) {
      applyServerError(error, form);
    }
  };

  const onSubmit = form.handleSubmit((values) => saveValues(values, false));

  const pickExisting = async (match: DuplicateCandidate) => {
    if (rosterState(match).on) toast.info(`${match.name} (${match.code}) is already on the list.`);
    else if (!(await changeRoster(match, "ACTIVE", openSeason))) return;

    onOpenChange(false);
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {handover
              ? `Login for ${handover.name}`
              : matches
                ? "Is this the same person?"
                : karigar
                  ? `Edit ${karigar.name}`
                  : "New staff or karigar"}
          </DialogTitle>
          <DialogDescription>
            {handover
              ? "Share these now. They are not shown again."
              : matches
                ? "Check before adding someone twice."
                : "Everyone who is paid: karigars, packers and office staff. The pay mode decides what each job earns; a new rate applies to future jobs only."}
          </DialogDescription>
        </DialogHeader>
        {handover ? (
          <>
            <LoginHandover login={handover.login} values={handover.values} />
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>Done</Button>
            </DialogFooter>
          </>
        ) : matches ? (
          <DuplicateMatches
            matches={matches}
            busy={isSubmitting}
            onUse={(match) => void pickExisting(match)}
            onBack={() => setMatches(null)}
            onDistinct={() => {
              setMatches(null);
              void form.handleSubmit((values) => saveValues(values, true))();
            }}
          />
        ) : (
          <form onSubmit={onSubmit} noValidate className="grid gap-5">
            {errors.root?.server ? <FormAlert>{errors.root.server.message}</FormAlert> : null}
            <section className="grid gap-4" aria-labelledby="karigar-details-heading">
              <SectionHeading id="karigar-details-heading">Details</SectionHeading>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="karigar-name" label="Name" error={errors.name?.message}>
                  <Input {...fieldProps("karigar-name", errors.name?.message)} autoFocus {...form.register("name")} />
                </Field>
                <Field id="karigar-phone" label="Phone" error={errors.phone?.message}>
                  <Input
                    {...fieldProps("karigar-phone", errors.phone?.message)}
                    type="tel"
                    {...form.register("phone")}
                  />
                </Field>
                <Field id="karigar-category" label="Category" error={errors.category?.message}>
                  <Controller
                    control={form.control}
                    name="category"
                    render={({ field }) => (
                      <Select
                        items={CATEGORIES.map((value) => ({
                          value,
                          label: CATEGORY_LABEL[value],
                        }))}
                        value={field.value}
                        onValueChange={(next) => next && field.onChange(next)}
                      >
                        <SelectTrigger id="karigar-category" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CATEGORIES.map((value) => (
                            <SelectItem key={value} value={value}>
                              {CATEGORY_LABEL[value]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
              </div>
            </section>

            <section className="grid gap-4 border-t pt-5" aria-labelledby="karigar-pay-heading">
              <SectionHeading id="karigar-pay-heading">Pay</SectionHeading>
              {seasonal ? (
                <p className="rounded-lg border bg-muted/40 px-3 py-2 text-[13px] text-muted-foreground">
                  <span className="font-medium text-foreground">Paid by the season.</span> A cutting master earns the
                  pieces they cut, once stitched, at each item&apos;s season rate. Set the rates and see what is due
                  on{" "}
                  <Link href="/karigar/cutting-pay" className="font-medium text-link underline-offset-2 hover:underline">
                    Cutting pay
                  </Link>
                  .
                </p>
              ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="karigar-pay" label="Paid" error={errors.payMode?.message}>
                  <Controller
                    control={form.control}
                    name="payMode"
                    render={({ field }) => (
                      <Select
                        items={CHOOSABLE_PAY_MODES.map((value) => ({
                          value,
                          label: PAY_MODE_LABEL[value],
                        }))}
                        value={field.value === "SEASONAL" ? "PER_PIECE" : field.value}
                        onValueChange={(next) => next && field.onChange(next)}
                      >
                        <SelectTrigger id="karigar-pay" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CHOOSABLE_PAY_MODES.map((value) => (
                            <SelectItem key={value} value={value}>
                              {PAY_MODE_LABEL[value]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
                {!canSeeRate ? (
                  <p className="self-end rounded-lg border bg-muted/40 px-3 py-2 text-[13px] text-muted-foreground">
                    The rate is set by someone who can see prices.
                  </p>
                ) : unit ? (
                  <Field id="karigar-rate" label="Rate" error={errors.payRate?.message}>
                    <InputGroup>
                      <InputGroupAddon>
                        <InputGroupText>Rs</InputGroupText>
                      </InputGroupAddon>
                      <InputGroupInput
                        {...fieldProps("karigar-rate", errors.payRate?.message)}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        {...form.register("payRate", { valueAsNumber: true })}
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupText>/ {unit}</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                  </Field>
                ) : (
                  <p className="self-end rounded-lg border bg-muted/40 px-3 py-2 text-[13px] text-muted-foreground">
                    Paid daily or by salary: finalized jobs post no per-job earning.
                  </p>
                )}
              </div>
              )}
              <Field id="karigar-notes" label="Notes" error={errors.notes?.message}>
                <Textarea
                  {...fieldProps("karigar-notes", errors.notes?.message)}
                  rows={2}
                  {...form.register("notes")}
                />
              </Field>
            </section>

            {canLink ? (
              <section className="grid gap-4 border-t pt-5" aria-labelledby="karigar-login-heading">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="grid gap-0.5">
                    <SectionHeading id="karigar-login-heading">Login</SectionHeading>
                    <p className="text-xs text-muted-foreground">
                      Lets them sign in and use what their role allows, including their own ledger.
                    </p>
                  </div>
                  <SegmentedControl
                    aria-label="Login"
                    value={loginChoice}
                    onValueChange={chooseLogin}
                    options={choices}
                  />
                </div>
                {loginChoice === "NEW" ? (
                  roles.data ? (
                    <LoginFields
                      // SAFETY: Values has `login: LoginValues`; LoginFields only reads and writes login.*.
                      form={form as unknown as UseFormReturn<{ login: LoginValues }>}
                      roles={roles.data.roles}
                      catalog={roles.data.catalog}
                      idPrefix="karigar-login"
                      forPerson
                    />
                  ) : (
                    <p className="text-[13px] text-muted-foreground">Loading roles…</p>
                  )
                ) : loginChoice === "EXISTING" ? (
                  <Field
                    id="karigar-login"
                    label="Existing login"
                    error={errors.userId?.message}
                    description="Logins made under Login accounts. Each login belongs to one person."
                  >
                    <Controller
                      control={form.control}
                      name="userId"
                      render={({ field }) => (
                        <Select
                          items={linkable.map((login) => ({
                            value: login.id,
                            label: loginLabel(login),
                          }))}
                          value={field.value || null}
                          onValueChange={(next) => field.onChange(next ?? "")}
                        >
                          <SelectTrigger
                            id="karigar-login"
                            className="w-full"
                            aria-invalid={errors.userId ? true : undefined}
                          >
                            <SelectValue placeholder={logins.isLoading ? "Loading…" : "Choose a login"} />
                          </SelectTrigger>
                          <SelectContent>
                            {linkable.map((login) => (
                              <SelectItem key={login.id} value={login.id} description={login.role.name}>
                                {loginLabel(login)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </Field>
                ) : null}
              </section>
            ) : null}

            {karigar ? (
              <Controller
                control={form.control}
                name="active"
                render={({ field }) => (
                  <div className="flex items-center gap-2 border-t pt-4">
                    <Checkbox
                      id="karigar-active"
                      checked={field.value}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                    />
                    <Label htmlFor="karigar-active" className="text-[13px] font-normal">
                      Active (can be chosen for new work)
                    </Label>
                  </div>
                )}
              />
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
                {loginChoice === "NEW" ? "Save and create login" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PersonStatus({ person }: { person: Karigar }) {
  const state = rosterState(person);

  return <StatusChip tone={state.on ? "success" : "neutral"}>{state.label}</StatusChip>;
}

/** An ended season's staff list is corrected with a reason; its posted work and pay do not change. */
function RosterReasonDialog({
  person,
  status,
  seasonName,
  onConfirm,
  onOpenChange,
}: {
  person: Karigar;
  status: "ACTIVE" | "ARCHIVED";
  seasonName: string;
  onConfirm: (reason: string) => Promise<boolean>;
  onOpenChange: (open: boolean) => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!reason.trim()) {
      setError("Say why the list is being corrected.");

      return;
    }

    setBusy(true);

    if (await onConfirm(reason.trim())) onOpenChange(false);
    else setBusy(false);
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {status === "ACTIVE" ? "Restore" : "Archive"} {person.name} in {seasonName}?
          </DialogTitle>
          <DialogDescription>
            {seasonName} has ended. This corrects its staff list only: the work and pay recorded in it stay as they are.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => void submit(event)} noValidate className="grid gap-5">
          <Field id="roster-reason" label="Reason" error={error}>
            <Textarea
              {...fieldProps("roster-reason", error)}
              autoFocus
              rows={2}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
              {status === "ACTIVE" ? "Restore" : "Archive"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const ROSTERS = [
  { value: "active", label: "Active" },
  { value: "archived", label: "Archived" },
] as const;

function columns(showPay: boolean): DataColumn<Karigar>[] {
  const all: (DataColumn<Karigar> | null)[] = [
    {
      id: "name",
      header: "Name",
      sortable: true,
      hideable: false,
      filter: { type: "text", placeholder: "Name or phone contains…" },
      skeleton: { sub: true, width: "w-28" },
      cell: (karigar) => (
        <>
          <p className="font-medium">{karigar.name}</p>
          <p className="text-xs text-muted-foreground">
            {karigarCode(karigar.number)}
            {karigar.phone ? ` · ${karigar.phone}` : ""}
            {karigar.user ? ` · login ${karigar.user.email ?? karigar.user.phone ?? ""}` : ""}
          </p>
        </>
      ),
    },
    {
      id: "category",
      header: "Works as",
      sortable: true,
      filter: {
        type: "enum",
        options: CATEGORIES.map((value) => ({
          value,
          label: CATEGORY_LABEL[value],
        })),
      },
      skeleton: { width: "w-24" },
      cell: (karigar) => CATEGORY_LABEL[karigar.category],
    },
    {
      id: "payMode",
      header: "Paid",
      className: "hidden md:table-cell",
      sortable: true,
      filter: {
        type: "enum",
        options: PAY_MODES.map((value) => ({
          value,
          label: PAY_MODE_LABEL[value],
        })),
      },
      skeleton: { width: "w-28" },
      cell: (karigar) => (
        <span className="text-muted-foreground">
          {PAY_MODE_LABEL[karigar.payMode]}
          {showPay && karigar.payRate !== null && PAY_UNIT[karigar.payMode]
            ? ` · ${moneyText(karigar.payRate)} / ${PAY_UNIT[karigar.payMode]}`
            : ""}
        </span>
      ),
    },
    showPay
      ? {
          id: "earned",
          header: "Earned",
          align: "right",
          sortable: true,
          filter: { type: "number", unit: "Rs" },
          skeleton: { width: "w-20" },
          cell: (karigar) => <span className="font-medium tabular-nums">{moneyText(karigar.earned)}</span>,
        }
      : null,
    {
      id: "status",
      header: "Status",
      sortable: true,
      skeleton: { width: "w-14" },
      cell: (karigar) => <PersonStatus person={karigar} />,
    },
  ];

  return all.flatMap((column) => (column ? [column] : []));
}

// Pay rates and lifetime earnings are prices: shown with See prices & costs (costing.view) only.
const WITH_PAY = columns(true);

const WITHOUT_PAY = columns(false);

function PeopleTable() {
  const { data: user } = useCurrentUser();
  const canManage = hasPermission(user, "karigar.manage");
  const canSeeCost = hasPermission(user, "costing.view");
  const canSeeLedger = hasPermission(user, "payments.view");
  const cols = canSeeCost ? WITH_PAY : WITHOUT_PAY;
  const table = useDataTableState(WITH_PAY);
  // The roster is the shown season's: an ended season lists who worked in it.
  const season = useSeason()?.season ?? null;
  const { filters, setFilters } = useUrlFilters(["roster"]);
  const roster = filters.roster === "archived" ? "archived" : "active";
  const rosterParams = { roster, seasonId: season?.id };
  const list = useKarigars({
    ...table.params,
    ...rosterParams,
    page: table.page,
    pageSize: table.pageSize,
  });
  const changeRoster = useRosterChange();
  const [correcting, setCorrecting] = useState<{ person: Karigar; status: "ACTIVE" | "ARCHIVED" } | null>(null);

  const setRoster = (person: Karigar, status: "ACTIVE" | "ARCHIVED") => {
    if (season?.status === "CLOSED") setCorrecting({ person, status });
    else void changeRoster(person, status, season);
  };
  const [dialog, setDialog] = useState<{
    karigar?: Karigar;
    key: number;
  } | null>(null);

  const newButton = canManage ? (
    <Button onClick={() => setDialog({ key: Date.now() })}>
      <Plus aria-hidden />
      Add person
    </Button>
  ) : null;

  return (
    <>
      <DataTable
        id="karigars"
        exportPath="/karigars/export"
        exportParams={{ ...table.params, ...rosterParams }}
        toolbarStart={
          <div className="flex items-center gap-2">
            <SegmentedControl
              aria-label="Staff list"
              value={roster}
              onValueChange={(value) => setFilters({ roster: value === "archived" ? "archived" : "" })}
              options={ROSTERS}
            />
            {season ? <span className="text-[13px] text-muted-foreground">{season.name}</span> : null}
          </div>
        }
        columns={cols}
        rows={list.data?.karigars}
        rowId={(karigar) => karigar.id}
        total={list.data?.total}
        state={table}
        isFetching={list.isFetching}
        isPlaceholderData={list.isPlaceholderData}
        error={list.error}
        onRetry={() => void list.refetch()}
        searchLabel="Search staff and karigars"
        searchPlaceholder="Search name or phone…"
        isEmpty={list.data !== undefined && list.data.total === 0 && !table.isFiltered && roster === "active"}
        empty={{
          icon: UserRound,
          title: "No staff or karigars yet",
          description: "Add cutting masters, tailors, packers and office staff with how each is paid.",
          action: newButton,
        }}
        toolbarEnd={newButton}
        onRowClick={canManage ? (karigar) => setDialog({ karigar, key: Date.now() }) : undefined}
        rowActions={
          canManage || canSeeLedger
            ? (karigar) => (
                <RowMenuItems
                  items={[
                    {
                      group: "goto",
                      label: "Payments & ledger",
                      icon: Wallet,
                      href: `/karigar/payments?person=${karigar.id}`,
                      hidden: !canSeeLedger,
                    },
                    {
                      group: "edit",
                      label: `Edit ${karigar.name}`,
                      onSelect: () => setDialog({ karigar, key: Date.now() }),
                      hidden: !canManage,
                    },
                    rosterState(karigar).on
                      ? {
                          group: "edit",
                          label: season ? `Archive for ${season.name}` : "Archive",
                          icon: Archive,
                          onSelect: () => setRoster(karigar, "ARCHIVED"),
                          hidden: !canManage,
                        }
                      : {
                          group: "edit",
                          label: season ? `Restore to ${season.name}` : "Restore",
                          icon: ArchiveRestore,
                          onSelect: () => setRoster(karigar, "ACTIVE"),
                          hidden: !canManage,
                        },
                  ]}
                />
              )
            : undefined
        }
      />
      {correcting && season ? (
        <RosterReasonDialog
          person={correcting.person}
          status={correcting.status}
          seasonName={season.name}
          onConfirm={(reason) => changeRoster(correcting.person, correcting.status, season, reason)}
          onOpenChange={(open) => (open ? null : setCorrecting(null))}
        />
      ) : null}
      {dialog ? (
        <KarigarDialog
          key={dialog.key}
          karigar={dialog.karigar}
          onOpenChange={(open) => (open ? null : setDialog(null))}
        />
      ) : null}
    </>
  );
}

/** Staff & Karigar: everyone who is paid, and the login accounts people sign in with, in one place. */
export function KarigarList() {
  const { data: user } = useCurrentUser();
  const { filters, resetTo: setFilters } = useUrlFilters(["tab"]);
  const canSeeLogins = hasPermission(user, "users.view");
  const tab = canSeeLogins && filters.tab === "logins" ? "logins" : "people";

  return (
    <ProductionPage
      title="Staff & Karigar"
      description="Everyone who works here and how each is paid, and the logins people sign in with."
      permission="karigar.view"
    >
      <div className="grid gap-4">
        {canSeeLogins ? (
          <Tabs value={tab} onValueChange={(value) => setFilters({ tab: value === "logins" ? "logins" : "" })}>
            <TabsList>
              <TabsTrigger value="people">Staff &amp; karigars</TabsTrigger>
              <TabsTrigger value="logins">Login accounts</TabsTrigger>
            </TabsList>
          </Tabs>
        ) : null}
        {tab === "logins" ? <UsersPanel /> : <PeopleTable />}
      </div>
    </ProductionPage>
  );
}
