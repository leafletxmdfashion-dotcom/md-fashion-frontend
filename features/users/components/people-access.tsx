"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, Lock, RotateCcw, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { factoryDay } from "@/lib/dates";
import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { SearchInput } from "@/components/search-input";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { authKeys } from "@/features/auth/api/auth.keys";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import type { Permission, UserStatus } from "@/features/auth/types/auth.types";
import { formatDate } from "@/features/fabric/lib/format";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { api, ApiError, unwrap, type ApiSuccess } from "@/lib/api-client";
import { cn } from "@/lib/utils";

import type { PermissionGroup } from "../types/user.types";

// Mirrors md_backend/src/modules/permissions/access.ts.

type Effect = "ALLOW" | "DENY";
type Choice = "ROLE" | Effect;

interface AccessPerson {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: UserStatus;
  lastLoginAt: string | null;
  role: { key: string; name: string; rank: number };
  karigar: { id: string; code: string; category: string | null } | null;
  editable: boolean;
  allowed: number;
  denied: number;
}

interface AccessDetail {
  person: Omit<AccessPerson, "allowed" | "denied">;
  owner: boolean;
  rolePermissions: Permission[];
  overrides: {
    permission: Permission;
    effect: Effect;
    reason: string | null;
    createdAt: string;
    createdBy: string | null;
  }[];
  effective: Permission[];
}

const accessKeys = {
  all: ["access"] as const,
  person: (id: string) => ["access", id] as const,
};

/** Rights that move money or change who may do what: flagged wherever they are granted. */
export const SENSITIVE: ReadonlySet<Permission> = new Set<Permission>([
  "costing.view",
  "payments.manage",
  "users.manage",
  "roles.manage",
  "fabric.adjust",
  "fabric.reverse",
  "cutting.reverse",
  "stitching.reverse",
  "godown.manage",
  "godown.import",
]);

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border bg-muted text-xs font-semibold text-muted-foreground"
    >
      {initials(name) || <UserRound className="size-4" />}
    </span>
  );
}

const STATUS_TONE = { ACTIVE: "success", INVITED: "info", DISABLED: "neutral", LOCKED: "danger" } as const;

function AccessSheet({
  personId,
  catalog,
  onOpenChange,
}: {
  personId: string;
  catalog: PermissionGroup[];
  onOpenChange: (open: boolean) => void;
}) {
  const { data: user } = useCurrentUser();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: accessKeys.person(personId),
    queryFn: async ({ signal }) => unwrap(api.get<ApiSuccess<AccessDetail>>(`/access/${personId}`, { signal })),
  });
  const save = useMutation({
    mutationFn: async (input: { overrides: { permission: Permission; effect: Effect }[]; reason: string }) =>
      unwrap(api.put<ApiSuccess<AccessDetail>>(`/access/${personId}`, input)),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: accessKeys.all }),
        queryClient.invalidateQueries({ queryKey: authKeys.me() }),
      ]),
  });
  const data = query.data;
  const [choices, setChoices] = useState<Record<string, Choice> | null>(null);
  const [reason, setReason] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | undefined>();

  const saved: Record<string, Choice> = Object.fromEntries(
    (data?.overrides ?? []).map((row) => [row.permission, row.effect]),
  );
  const current = choices ?? saved;
  const choiceOf = (permission: Permission): Choice => current[permission] ?? "ROLE";
  const changed = [...new Set([...Object.keys(saved), ...Object.keys(current)])].filter(
    (key) => (saved[key] ?? "ROLE") !== (current[key] ?? "ROLE"),
  );
  const editable = Boolean(data?.person.editable) && !data?.owner;
  const fromRole = new Set(data?.rolePermissions ?? []);
  const has = (permission: Permission) => {
    const choice = choiceOf(permission);

    return choice === "ALLOW" || (choice === "ROLE" && fromRole.has(permission));
  };
  const total = catalog.reduce((sum, group) => sum + group.permissions.length, 0);
  const granted = catalog.flatMap((group) => group.permissions).filter((permission) => has(permission.key)).length;
  const needle = search.trim().toLowerCase();

  /** Turning a right on or off for this person: the same as the role clears the override. */
  const setEffective = (permission: Permission, on: boolean) =>
    setChoice(permission, on === fromRole.has(permission) ? "ROLE" : on ? "ALLOW" : "DENY");

  const setChoice = (permission: Permission, choice: Choice) =>
    setChoices((now) => {
      const next = { ...(now ?? saved) };

      if (choice === "ROLE") delete next[permission];
      else next[permission] = choice;

      return next;
    });

  const submit = async () => {
    setError(null);
    setReasonError(undefined);

    if (reason.trim().length < 3) {
      setReasonError("Say why access is changing (at least 3 characters).");

      return;
    }

    try {
      const result = await save.mutateAsync({
        overrides: Object.entries(current)
          .filter(([, choice]) => choice !== "ROLE")
          .map(([permission, choice]) => ({ permission: permission as Permission, effect: choice as Effect })),
        reason: reason.trim(),
      });

      queryClient.setQueryData(accessKeys.person(personId), result);
      setChoices(null);
      setReason("");
      toast.success(`Access for ${result.person.name} saved. It applies from their next click.`);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save the access.");
    }
  };

  return (
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent className="data-[side=right]:sm:max-w-5xl">
        {query.isError ? (
          <ErrorState title="Could not load this person" error={query.error} onRetry={() => void query.refetch()} />
        ) : !data ? (
          <div className="grid gap-3 p-6" aria-busy>
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="mt-4 h-96" />
          </div>
        ) : (
          <>
            <SheetHeader>
              <div className="flex items-center gap-3">
                <Avatar name={data.person.name} />
                <div className="min-w-0">
                  <SheetTitle className="truncate">{data.person.name}</SheetTitle>
                  <SheetDescription className="truncate">
                    {data.person.role.name} role ·{" "}
                    {data.person.karigar ? `Karigar ${data.person.karigar.code}` : "Staff"}
                    {data.person.email || data.person.phone ? ` · ${data.person.email ?? data.person.phone}` : ""}
                  </SheetDescription>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-[13px]">
                <div className="rounded-md border px-3 py-2">
                  <p className="text-xs text-muted-foreground">Can do</p>
                  <p className="font-semibold tabular-nums">
                    {granted} of {total}
                  </p>
                </div>
                <div className="rounded-md border px-3 py-2">
                  <p className="text-xs text-muted-foreground">Added</p>
                  <p className="font-semibold text-success tabular-nums">
                    {Object.values(current).filter((choice) => choice === "ALLOW").length}
                  </p>
                </div>
                <div className="rounded-md border px-3 py-2">
                  <p className="text-xs text-muted-foreground">Removed</p>
                  <p className="font-semibold text-destructive tabular-nums">
                    {Object.values(current).filter((choice) => choice === "DENY").length}
                  </p>
                </div>
              </div>
            </SheetHeader>

            <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-6 pb-6">
              {data.owner ? (
                <p className="flex items-center gap-2 rounded-lg border bg-muted/50 px-4 py-2.5 text-[13px] text-muted-foreground">
                  <ShieldCheck className="size-4 shrink-0" aria-hidden />
                  Owners always hold every permission.
                </p>
              ) : !editable ? (
                <p className="flex items-center gap-2 rounded-lg border bg-muted/50 px-4 py-2.5 text-[13px] text-muted-foreground">
                  <Lock className="size-4 shrink-0" aria-hidden />
                  {data.person.id === user?.id
                    ? "You cannot change your own access."
                    : "You can only change access for people ranked below you."}
                </p>
              ) : (
                <p className="text-[13px] text-muted-foreground">
                  Switches start from the <strong className="text-foreground">{data.person.role.name}</strong> role.
                  Turn any permission on or off for this person only; a whole module at once with its box.
                </p>
              )}
              {error ? <FormAlert>{error}</FormAlert> : null}

              <SearchInput
                label="Search permissions"
                placeholder="Search permissions…"
                value={search}
                onChange={setSearch}
                className="w-full"
              />

              {/* Masonry: module cards keep their own height and fill two columns without gaps. */}
              <div className="columns-1 gap-3 lg:columns-2 [&>*]:mb-3 [&>*]:break-inside-avoid">
                {catalog.map((group) => {
                  const shown = group.permissions.filter(
                    (permission) =>
                      !needle ||
                      `${group.module} ${permission.label} ${permission.description}`.toLowerCase().includes(needle),
                  );

                  if (shown.length === 0) return null;

                  const keys = group.permissions.map((permission) => permission.key);
                  const on = keys.filter(has).length;
                  const changeable = keys.filter((key) => editable && hasPermission(user, key));

                  return (
                    <fieldset key={group.module} className="overflow-hidden rounded-lg border bg-card">
                      <legend className="sr-only">{group.module}</legend>
                      <div className="flex items-center gap-3 border-b bg-surface-subtle px-4 py-2.5">
                        <Checkbox
                          aria-label={`All ${group.module} permissions`}
                          checked={on === keys.length}
                          indeterminate={on > 0 && on < keys.length}
                          disabled={changeable.length === 0}
                          onCheckedChange={(checked) => {
                            for (const key of changeable) setEffective(key, checked);
                          }}
                        />
                        <span className="text-[13px] font-semibold">{group.module}</span>
                        {/* Prices and costs: given to Owner and Admin by default, to others only on purpose. */}
                        {group.module === "Prices & money" ? (
                          <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning">
                            Sensitive
                          </span>
                        ) : null}
                        <span
                          className={cn(
                            "ml-auto rounded-full px-2 py-0.5 text-xs tabular-nums",
                            on > 0 ? "bg-primary-soft text-link" : "text-muted-foreground",
                          )}
                        >
                          {on === keys.length ? "All" : on === 0 ? "None" : `${on} of ${keys.length}`}
                        </span>
                      </div>
                      <ul className="divide-y">
                        {shown.map((permission) => {
                          const choice = choiceOf(permission.key);
                          const inRole = fromRole.has(permission.key);
                          const mine = hasPermission(user, permission.key);
                          const id = `access-${permission.key}`;
                          const disabled = !editable || !mine;

                          return (
                            <li
                              key={permission.key}
                              className={cn(
                                "flex items-start justify-between gap-4 px-4 py-2.5",
                                choice === "ALLOW" && "bg-success-soft/40",
                                choice === "DENY" && "bg-destructive-soft/40",
                              )}
                            >
                              <label htmlFor={id} className={cn("grid min-w-0 gap-0.5", !disabled && "cursor-pointer")}>
                                <span className="flex flex-wrap items-center gap-1.5 text-[13px] font-medium">
                                  {permission.label}
                                  {SENSITIVE.has(permission.key) ? (
                                    <StatusChip tone="warning">Sensitive</StatusChip>
                                  ) : null}
                                  {choice === "ALLOW" ? (
                                    <StatusChip tone="success">Added</StatusChip>
                                  ) : choice === "DENY" ? (
                                    <StatusChip tone="danger">Removed</StatusChip>
                                  ) : null}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  {permission.description}
                                  {choice === "ROLE" ? "" : ` The role has it ${inRole ? "on" : "off"}.`}
                                  {editable && !mine ? " You don't hold this one yourself." : ""}
                                </span>
                              </label>
                              <Switch
                                id={id}
                                className="mt-0.5"
                                checked={has(permission.key)}
                                disabled={disabled}
                                onCheckedChange={(checked) => setEffective(permission.key, checked)}
                              />
                            </li>
                          );
                        })}
                      </ul>
                    </fieldset>
                  );
                })}
              </div>

              {data.overrides.length > 0 ? (
                <section className="grid gap-1.5 text-xs text-muted-foreground">
                  <h3 className="text-[13px] font-medium text-foreground">Why these changes</h3>
                  {data.overrides.map((row) => (
                    <p key={row.permission}>
                      <span className="font-mono">{row.permission}</span> {row.effect === "ALLOW" ? "added" : "removed"}{" "}
                      by {row.createdBy ?? "someone"} on {formatDate(factoryDay(row.createdAt))}
                      {row.reason ? `: ${row.reason}` : ""}
                    </p>
                  ))}
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-fit"
                    render={<Link href={`/audit-log?target=${data.person.id}`} />}
                    nativeButton={false}
                  >
                    Full history in the audit log
                  </Button>
                </section>
              ) : null}
            </div>

            {editable ? (
              <SheetFooter className="grid gap-3 border-t bg-muted/30">
                {changed.length > 0 ? (
                  <Field
                    id="access-reason"
                    label={`Why? (${changed.length} change${changed.length === 1 ? "" : "s"})`}
                    error={reasonError}
                  >
                    <Textarea
                      {...fieldProps("access-reason", reasonError)}
                      rows={2}
                      maxLength={500}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="e.g. Covering the godown while Ram is on leave"
                    />
                  </Field>
                ) : null}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={Object.keys(current).length === 0}
                    onClick={() => setChoices({})}
                  >
                    <RotateCcw aria-hidden />
                    Reset to role
                  </Button>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={changed.length === 0 || save.isPending}
                      onClick={() => {
                        setChoices(null);
                        setReason("");
                      }}
                    >
                      Discard
                    </Button>
                    <Button
                      type="button"
                      disabled={changed.length === 0 || save.isPending}
                      onClick={() => void submit()}
                    >
                      {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                      Save access
                    </Button>
                  </div>
                </div>
              </SheetFooter>
            ) : null}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

const KIND_ITEMS = [
  { value: "", label: "Everyone" },
  { value: "staff", label: "Staff" },
  { value: "karigar", label: "Karigars" },
  { value: "custom", label: "Custom access" },
];

/** Everyone with a login: their role and any rights given or taken on top of it. */
export function PeopleAccess({ catalog }: { catalog: PermissionGroup[] }) {
  const people = useQuery({
    queryKey: accessKeys.all,
    queryFn: async ({ signal }) =>
      (await unwrap(api.get<ApiSuccess<{ people: AccessPerson[] }>>("/access", { signal }))).people,
  });
  const { filters, setFilters } = useUrlFilters(["q", "who", "person"]);
  const needle = filters.q.toLowerCase();
  const rows = (people.data ?? []).filter(
    (row) =>
      (!filters.who ||
        (filters.who === "staff" && !row.karigar) ||
        (filters.who === "karigar" && row.karigar) ||
        (filters.who === "custom" && row.allowed + row.denied > 0)) &&
      (!needle ||
        [row.name, row.email ?? "", row.phone ?? "", row.role.name, row.karigar?.code ?? ""].some((text) =>
          text.toLowerCase().includes(needle),
        )),
  );

  if (people.isError) {
    return <ErrorState title="Could not load people" error={people.error} onRetry={() => void people.refetch()} />;
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          label="Search people"
          placeholder="Search name, login, role or K-code…"
          value={filters.q}
          onChange={(q) => setFilters({ q })}
          className="w-full bg-card sm:w-80"
        />
        <Select
          items={KIND_ITEMS}
          value={filters.who}
          onValueChange={(value) => setFilters({ who: String(value ?? "") })}
        >
          <SelectTrigger aria-label="Show" className="w-full bg-card sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {KIND_ITEMS.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="ml-auto text-xs text-muted-foreground">
          Only people with a login. Give one under{" "}
          <Link href="/karigar?tab=logins" className="text-link hover:underline">
            Staff &amp; Karigar
          </Link>
          .
        </p>
      </div>

      <div className="relative min-w-0 overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-[13px]">
          <thead className="border-b bg-surface-subtle text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Person</th>
              <th className="px-4 py-2.5 text-left font-medium">Role</th>
              <th className="px-4 py-2.5 text-left font-medium">Access</th>
              <th className="hidden px-4 py-2.5 text-left font-medium md:table-cell">Status</th>
              <th className="hidden px-4 py-2.5 text-left font-medium lg:table-cell">Last sign-in</th>
              <th className="px-4 py-2.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {!people.data
              ? Array.from({ length: 5 }, (_, index) => (
                  <tr key={index}>
                    <td colSpan={6} className="px-4 py-3">
                      <Skeleton className="h-8" />
                    </td>
                  </tr>
                ))
              : rows.map((row) => (
                  <tr
                    key={row.id}
                    className="cursor-pointer transition-colors hover:bg-muted/50"
                    onClick={() => setFilters({ person: row.id })}
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <Avatar name={row.name} />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{row.name}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {row.karigar ? `Karigar ${row.karigar.code}` : "Staff"} · {row.email ?? row.phone ?? "—"}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">{row.role.name}</td>
                    <td className="px-4 py-2.5">
                      {row.role.key === "OWNER" ? (
                        <span className="text-muted-foreground">Everything</span>
                      ) : row.allowed + row.denied === 0 ? (
                        <span className="text-muted-foreground">Role default</span>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {row.allowed ? <StatusChip tone="success">+{row.allowed} added</StatusChip> : null}
                          {row.denied ? <StatusChip tone="danger">−{row.denied} removed</StatusChip> : null}
                        </span>
                      )}
                    </td>
                    <td className="hidden px-4 py-2.5 md:table-cell">
                      <StatusChip tone={STATUS_TONE[row.status]}>{row.status.toLowerCase()}</StatusChip>
                    </td>
                    <td className="hidden px-4 py-2.5 text-muted-foreground lg:table-cell">
                      {row.lastLoginAt ? formatDate(factoryDay(row.lastLoginAt)) : "Never"}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        variant={row.editable ? "outline" : "ghost"}
                        size="sm"
                        className={cn(!row.editable && "text-muted-foreground")}
                        onClick={(event) => {
                          event.stopPropagation();
                          setFilters({ person: row.id });
                        }}
                      >
                        <KeyRound aria-hidden />
                        {row.editable ? "Manage" : "View"}
                      </Button>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
        {people.data && rows.length === 0 ? (
          <EmptyState title="No one matches" description="Try another search or show everyone." />
        ) : null}
      </div>

      {filters.person ? (
        <AccessSheet
          key={filters.person}
          personId={filters.person}
          catalog={catalog}
          onOpenChange={(open) => (open ? undefined : setFilters({ person: "" }))}
        />
      ) : null}
    </div>
  );
}
