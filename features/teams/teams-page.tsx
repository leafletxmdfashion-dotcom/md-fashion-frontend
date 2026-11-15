"use client";

import { Loader2, Package, Plus, Shirt, StickyNote, UserRound, UsersRound, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Field, fieldProps } from "@/components/form/field";
import { FormAlert } from "@/components/form/form-alert";
import { Page } from "@/components/page-header";
import { SearchInput } from "@/components/search-input";
import { StatCard } from "@/components/stat-card";
import { EmptyState, ErrorState } from "@/components/states";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { RequirePermission } from "@/features/auth/components/require-permission";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { useKarigarOptions } from "@/features/production/hooks/use-production";
import { CATEGORY_LABEL, karigarCode } from "@/features/production/lib/format";
import type { KarigarCategory } from "@/features/production/types/production.types";
import { useCreateTeam, useTeams, useUpdateTeam } from "@/features/stitching/hooks/use-stitching";
import type { Team, TeamKind } from "@/features/stitching/types/stitching.types";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

const KIND = {
  JOGADI: {
    label: "Jogadi",
    icon: Shirt,
    title: "Jogadi team",
    hint: "Stitching. Cut pieces are issued to the team and its pay is split over the members.",
  },
  PACKING: {
    label: "Packing",
    icon: Package,
    title: "Packing team",
    hint: "Packs Good pieces into the godown, paid per piece and split over the members.",
  },
} as const satisfies Record<TeamKind, { label: string; icon: typeof Shirt; title: string; hint: string }>;

const n = (value: number) => value.toLocaleString("en-IN");

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");

function Initials({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-full border bg-muted text-[11px] font-semibold text-muted-foreground",
        className,
      )}
    >
      {initials(name) || <UserRound className="size-3.5" />}
    </span>
  );
}

interface Person {
  id: string;
  name: string;
  code: string;
  category: KarigarCategory;
}

/** Type picker: two cards, one per team kind. Fixed once the team exists. */
function KindPicker({
  value,
  onChange,
  locked,
}: {
  value: TeamKind;
  onChange: (kind: TeamKind) => void;
  locked: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Team type" className="grid gap-2 sm:grid-cols-2">
      {(Object.keys(KIND) as TeamKind[]).map((kind) => {
        const { label, icon: Icon, hint } = KIND[kind];
        const checked = value === kind;

        return (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={checked}
            disabled={locked && !checked}
            onClick={() => onChange(kind)}
            className={cn(
              "flex items-start gap-3 rounded-lg border bg-card p-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              checked ? "border-primary ring-1 ring-primary" : "hover:bg-muted/60",
              locked && !checked ? "cursor-not-allowed opacity-45" : null,
              locked && checked ? "cursor-default" : null,
            )}
          >
            <span
              className={cn(
                "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border",
                checked ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
            </span>
            <span className="grid gap-0.5">
              <span className="text-[13px] font-semibold">{label}</span>
              <span className="text-xs leading-5 text-muted-foreground">{hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function TeamDialog({
  team,
  defaultKind,
  onOpenChange,
}: {
  team: Team | null;
  defaultKind: TeamKind;
  onOpenChange: (open: boolean) => void;
}) {
  const karigars = useKarigarOptions();
  const create = useCreateTeam();
  const update = useUpdateTeam();
  const [kind, setKind] = useState<TeamKind>(team?.kind ?? defaultKind);
  const [name, setName] = useState(team?.name ?? "");
  const [active, setActive] = useState(team?.active ?? true);
  const [notes, setNotes] = useState(team?.notes ?? "");
  const [showNotes, setShowNotes] = useState(Boolean(team?.notes));
  const [members, setMembers] = useState<Person[]>(
    team?.members.map((member) => ({
      id: member.karigarId,
      name: member.name,
      code: member.code,
      category: member.category,
    })) ?? [],
  );
  const [pickerKey, setPickerKey] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const saving = create.isPending || update.isPending;

  const chosen = new Set(members.map((member) => member.id));
  const available: Person[] = (karigars.data ?? [])
    .filter((karigar) => !chosen.has(karigar.id))
    .map((karigar) => ({
      id: karigar.id,
      name: karigar.name,
      code: karigarCode(karigar.number),
      category: karigar.category,
    }));

  const add = (person: Person | null) => {
    if (!person) return;

    setMembers((current) => [...current, person]);
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== "members")));
    // Remount the picker so it empties for the next name.
    setPickerKey((key) => key + 1);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const next: Record<string, string> = {};

    if (!name.trim()) next.name = "Enter the team name.";

    if (members.length === 0) next.members = "Add at least one member.";

    setErrors(next);

    if (Object.keys(next).length > 0) return;

    const input = {
      kind,
      name: name.trim(),
      active,
      notes: notes.trim() || null,
      members: members.map((member) => ({ karigarId: member.id })),
    };

    try {
      const saved = team ? await update.mutateAsync({ id: team.id, ...input }) : await create.mutateAsync(input);

      toast.success(team ? `${saved.name} saved.` : `${saved.name} (${saved.code}) created.`);
      onOpenChange(false);
    } catch (caught) {
      const apiError = caught instanceof ApiError ? caught : null;
      const details = Object.entries(apiError?.details ?? {}).map(([key, messages]) => [
        key.startsWith("members") ? "members" : key,
        messages[0] ?? "",
      ]);

      setErrors(Object.fromEntries(details));
      setFormError(apiError?.message ?? "Could not save the team.");
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-xl">
        <DialogHeader className="border-b px-6 pt-6 pb-4">
          <DialogTitle>{team ? `Edit ${team.name}` : "New team"}</DialogTitle>
          <DialogDescription>
            {team
              ? "Changes apply to new work only. Work already given keeps the team it was given to."
              : "Group karigars who work and get paid together. Pay is split equally between members."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(event) => void submit(event)} noValidate className="flex min-h-0 flex-1 flex-col">
          <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto px-6 py-5">
            {formError ? <FormAlert>{formError}</FormAlert> : null}

            <section className="grid gap-2.5" aria-labelledby="team-type-heading">
              <div className="flex items-baseline justify-between gap-2">
                <h3 id="team-type-heading" className="text-[13px] font-medium text-foreground/90">
                  Type
                </h3>
                {team ? <span className="text-xs text-muted-foreground">Fixed once the team is made</span> : null}
              </div>
              <KindPicker value={kind} onChange={setKind} locked={Boolean(team)} />
              {errors.kind ? <p className="text-xs text-destructive">{errors.kind}</p> : null}
            </section>

            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
              <Field id="team-name" label="Team name" error={errors.name}>
                <Input
                  {...fieldProps("team-name", errors.name)}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder={kind === "PACKING" ? "e.g. Packing A" : "e.g. Ram's team"}
                  autoComplete="off"
                  autoFocus={!team}
                  maxLength={60}
                />
              </Field>
              {team ? (
                <div className="grid gap-1.5">
                  <span className="text-[13px] font-medium text-foreground/90">Status</span>
                  <label className="flex h-9 items-center gap-2.5 rounded-md border px-3 text-[13px]">
                    <Switch checked={active} onCheckedChange={setActive} aria-label="Active" />
                    {active ? "Active" : "Inactive"}
                  </label>
                </div>
              ) : null}
            </div>

            <section className="grid gap-2.5" aria-labelledby="team-members-heading">
              <div className="flex items-baseline justify-between gap-2">
                <h3 id="team-members-heading" className="text-[13px] font-medium text-foreground/90">
                  Members
                </h3>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {members.length === 0
                    ? "None yet"
                    : `${members.length} ${members.length === 1 ? "person" : "people"}`}
                </span>
              </div>

              <Combobox
                key={pickerKey}
                items={available}
                value={null}
                onValueChange={(person: Person | null) => add(person)}
                itemToStringLabel={(person: Person) => person.name}
                isItemEqualToValue={(a: Person, b: Person) => a.id === b.id}
              >
                <ComboboxInput
                  placeholder={karigars.isLoading ? "Loading karigars…" : "Search a karigar to add…"}
                  aria-label="Add a member"
                  aria-invalid={errors.members ? true : undefined}
                  className="h-9"
                />
                <ComboboxContent>
                  <ComboboxEmpty>No karigar found.</ComboboxEmpty>
                  <ComboboxList>
                    {(person: Person) => (
                      <ComboboxItem key={person.id} value={person}>
                        <Initials name={person.name} className="size-6 text-[10px]" />
                        <span className="min-w-0 flex-1 truncate">{person.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {person.code} · {CATEGORY_LABEL[person.category]}
                        </span>
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>

              {members.length > 0 ? (
                <ul className="divide-y rounded-lg border" aria-label="Members">
                  {members.map((member) => (
                    <li key={member.id} className="flex items-center gap-3 px-3 py-2">
                      <Initials name={member.name} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium">{member.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {member.code} · {CATEGORY_LABEL[member.category]}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${member.name}`}
                        onClick={() => setMembers((current) => current.filter((item) => item.id !== member.id))}
                      >
                        <X aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-lg border border-dashed px-4 py-6 text-center text-[13px] text-muted-foreground">
                  Search above to add the people in this team.
                </div>
              )}
              {errors.members ? <p className="text-xs text-destructive">{errors.members}</p> : null}
              {karigars.data?.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No karigars yet.{" "}
                  <Link href="/karigar" className="text-link hover:underline">
                    Add them in Staff &amp; Karigar
                  </Link>
                  .
                </p>
              ) : null}
            </section>

            {showNotes ? (
              <Field id="team-notes" label="Notes" description="Optional">
                <Textarea
                  id="team-notes"
                  rows={2}
                  value={notes}
                  maxLength={500}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder={kind === "PACKING" ? "e.g. Works the evening shift" : "e.g. Specialises in collars"}
                />
              </Field>
            ) : (
              <div>
                <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={() => setShowNotes(true)}>
                  <StickyNote aria-hidden />
                  Add a note
                </Button>
              </div>
            )}
          </div>

          <DialogFooter className="m-0 items-center border-t bg-muted/40 px-6 py-3 sm:justify-between">
            <p className="hidden text-xs text-muted-foreground sm:block">
              {KIND[kind].title} · {members.length} {members.length === 1 ? "member" : "members"} · split equally
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="animate-spin" aria-hidden /> : null}
                {team ? "Save changes" : "Create team"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TeamCard({ team, canManage, onEdit }: { team: Team; canManage: boolean; onEdit: () => void }) {
  const { icon: Icon, label } = KIND[team.kind];
  const shown = team.members.slice(0, 5);
  const names = team.members.map((member) => member.name).join(", ");

  return (
    <li className={cn("grid content-start gap-4 rounded-lg border bg-card p-4", !team.active && "opacity-75")}>
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-md border bg-muted/60 text-muted-foreground">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold">{team.name}</h2>
          <p className="text-xs text-muted-foreground">
            {team.code} · {label}
          </p>
        </div>
        {team.active ? (
          <StatusChip tone="success">Active</StatusChip>
        ) : (
          <StatusChip tone="neutral">Inactive</StatusChip>
        )}
      </div>

      <div className="flex items-center gap-3">
        <div className="flex -space-x-2" aria-hidden>
          {shown.map((member) => (
            <Initials key={member.karigarId} name={member.name} className="ring-2 ring-card" />
          ))}
          {team.members.length > shown.length ? (
            <span className="inline-flex size-7 items-center justify-center rounded-full border bg-muted text-[11px] font-semibold ring-2 ring-card">
              +{team.members.length - shown.length}
            </span>
          ) : null}
        </div>
        <p className="min-w-0 truncate text-[13px] text-muted-foreground" title={names}>
          <span className="sr-only">Members: </span>
          {names}
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 border-t pt-3 text-[13px]">
        {team.kind === "JOGADI" ? (
          <Link href={`/stitching?team=${team.id}`} className="text-link hover:underline">
            <span className="font-semibold tabular-nums">{n(team.piecesHeld)}</span> pcs with team
          </Link>
        ) : (
          <Link href={`/packing?tab=entries&teamId=${team.id}`} className="text-link hover:underline">
            <span className="font-semibold tabular-nums">{n(team.packedThisMonth)}</span> pcs packed this month
          </Link>
        )}
        {canManage ? (
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Edit ${team.name}`}>
            Edit
          </Button>
        ) : null}
      </div>
    </li>
  );
}

const STATUS_ITEMS = [
  { value: "", label: "Any status" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

export function TeamsPage() {
  const { data: user } = useCurrentUser();
  const teams = useTeams();
  const [editing, setEditing] = useState<{ team: Team | null; key: number } | null>(null);
  const canManage = hasPermission(user, "karigar.manage");
  const { filters, setFilters, clearFilters } = useUrlFilters(["q", "status", "kind"]);
  const kind: TeamKind | "" = filters.kind === "JOGADI" || filters.kind === "PACKING" ? filters.kind : "";
  // ponytail: teams are few (tens), so they are searched here rather than on the server.
  const needle = filters.q.toLowerCase();
  const all = teams.data ?? [];

  const shown = all.filter(
    (team) =>
      (!kind || team.kind === kind) &&
      (!filters.status || (filters.status === "active") === team.active) &&
      (!needle ||
        [team.name, team.code, ...team.members.map((member) => member.name)].some((text) =>
          text.toLowerCase().includes(needle),
        )),
  );

  const count = (of: TeamKind) => all.filter((team) => team.kind === of).length;
  const people = new Set(
    all.filter((team) => team.active).flatMap((team) => team.members.map((member) => member.karigarId)),
  );
  const searched = Boolean(filters.q || filters.status);
  const openNew = () => setEditing({ team: null, key: Date.now() });

  return (
    <RequirePermission permission="karigar.view" title="Teams">
      <Page
        title="Teams"
        description="Jogadi teams stitch, packing teams pack. A team's pay is split equally between its members."
        actions={
          canManage ? (
            <Button onClick={openNew}>
              <Plus aria-hidden />
              New team
            </Button>
          ) : null
        }
      >
        {teams.isError ? (
          <ErrorState title="Could not load teams" error={teams.error} onRetry={() => void teams.refetch()} />
        ) : !teams.data ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-busy>
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-40" />
            ))}
          </div>
        ) : (
          <div className="grid gap-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard
                label="Jogadi teams"
                icon={Shirt}
                value={n(count("JOGADI"))}
                onClick={() => setFilters({ kind: "JOGADI" })}
              />
              <StatCard
                label="Packing teams"
                icon={Package}
                value={n(count("PACKING"))}
                onClick={() => setFilters({ kind: "PACKING" })}
              />
              <StatCard label="People in active teams" icon={UsersRound} value={n(people.size)} />
              <StatCard
                label="Pieces with Jogadis"
                icon={Shirt}
                value={n(all.reduce((sum, team) => sum + team.piecesHeld, 0))}
                href="/stitching"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Tabs
                value={kind || "ALL"}
                onValueChange={(value) => setFilters({ kind: value === "ALL" ? "" : String(value) })}
              >
                <TabsList>
                  <TabsTrigger value="ALL">All · {all.length}</TabsTrigger>
                  <TabsTrigger value="JOGADI">Jogadi · {count("JOGADI")}</TabsTrigger>
                  <TabsTrigger value="PACKING">Packing · {count("PACKING")}</TabsTrigger>
                </TabsList>
              </Tabs>
              <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                <SearchInput
                  label="Search teams"
                  placeholder="Search team, code or member…"
                  value={filters.q}
                  onChange={(q) => setFilters({ q })}
                  className="w-full bg-card sm:w-72"
                />
                <Select
                  items={STATUS_ITEMS}
                  value={filters.status}
                  onValueChange={(value) => setFilters({ status: String(value ?? "") })}
                >
                  <SelectTrigger aria-label="Filter by status" className="w-full bg-card sm:w-36">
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
                {searched ? (
                  <Button variant="ghost" size="sm" onClick={() => setFilters({ q: "", status: "" })}>
                    Reset
                  </Button>
                ) : null}
              </div>
            </div>

            {all.length === 0 ? (
              <div className="rounded-lg border bg-card">
                <EmptyState
                  icon={UsersRound}
                  title="No teams yet"
                  description="Make a Jogadi team to issue cut pieces for stitching, or a packing team to pack Good pieces."
                  action={
                    canManage ? (
                      <Button size="sm" onClick={openNew}>
                        <Plus aria-hidden />
                        New team
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : shown.length === 0 ? (
              <div className="rounded-lg border bg-card">
                <EmptyState
                  title={searched || !kind ? "No teams match" : `No ${KIND[kind].label.toLowerCase()} teams yet`}
                  description={searched || !kind ? "Try another search, or clear the filters." : KIND[kind].hint}
                  action={
                    <Button variant="outline" size="sm" onClick={clearFilters}>
                      Show all teams
                    </Button>
                  }
                />
              </div>
            ) : (
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {shown.map((team) => (
                  <TeamCard
                    key={team.id}
                    team={team}
                    canManage={canManage}
                    onEdit={() => setEditing({ team, key: Date.now() })}
                  />
                ))}
              </ul>
            )}
          </div>
        )}

        {editing ? (
          <TeamDialog
            key={editing.key}
            team={editing.team}
            defaultKind={kind || "JOGADI"}
            onOpenChange={(open) => (open ? undefined : setEditing(null))}
          />
        ) : null}
      </Page>
    </RequirePermission>
  );
}
