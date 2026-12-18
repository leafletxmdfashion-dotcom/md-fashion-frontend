"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { api, ApiError, unwrap, type ApiSuccess } from "@/lib/api-client";
import { cn } from "@/lib/utils";

// Offcuts left by cutting, and what is made from them (md_backend src/modules/wastage).
// A source is a reference for tracing: a listed offcut, or just the fabric the scrap came from.
// It never carries a quantity to draw down.

export type WastageSourceRef =
  | { kind: "LISTED_OFFCUT"; cuttingMovementId: string }
  | { kind: "FABRIC_REFERENCE"; fabricId: string };

export interface FabricRef {
  id: string;
  code: string;
  name: string;
  unit: "KG" | "METER";
}

export interface WastageSource {
  id: string;
  kind: "LISTED_OFFCUT" | "FABRIC_REFERENCE";
  fabric: FabricRef;
  batch: { id: string; number: number; code: string } | null;
  lot: { id: string; lotNumber: string } | null;
  colour: string;
  thaan: string;
  date: string | null;
  season: { id: string; name: string } | null;
}

export interface WastageReuse {
  kind: "CUTTING" | "STITCHING";
  id: string;
  code: string;
  lotId: string;
  lotNumber: string;
  article: string;
  pieces: number;
  date: string;
  by: string;
  deleted: boolean;
}

export interface WastageRegisterRow extends WastageSource {
  /** What cutting worked out was left over. An estimate: reuse is counted in pieces, never subtracted. */
  estimate: { quantity: string; unit: "KG" | "METER" } | null;
  status: "AVAILABLE" | "USED_UP" | "REFERENCE";
  usedUp: { at: string; by: string | null; note: string | null } | null;
  reuses: WastageReuse[];
}

/** What a posted record says it was made from. */
export interface RecordedSource {
  kind: "LISTED_OFFCUT" | "FABRIC_REFERENCE";
  cuttingMovementId: string | null;
  fabricId: string;
  label: string;
  batch: { id: string; code: string } | null;
}

export interface CutFromWastageInput {
  source: WastageSourceRef;
  article: { name: string; code: null };
  lotNumber: string;
  cuttingDate: string;
  cuttingMasterId: string;
  notes: string | null;
  outputs: { sizeLabel: string; colour?: string; quantity: number }[];
}

type Filters = Record<string, string | number | undefined>;

const clean = (filters: Filters) =>
  Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined && value !== ""));

const POSTING = { timeout: 60_000 };

export const wastageSourceKeys = {
  all: ["wastage-sources"] as const,
  sources: (filters: Filters) => ["wastage-sources", "list", filters] as const,
  register: (filters: Filters) => ["wastage-sources", "register", filters] as const,
  fabrics: (search: string) => ["wastage-sources", "fabrics", search] as const,
};

export const wastageSourceApi = {
  sources(filters: Filters, signal?: AbortSignal) {
    return unwrap(
      api.get<ApiSuccess<{ sources: WastageSource[]; total: number }>>("/wastage/sources", {
        params: clean(filters),
        signal,
      }),
    );
  },

  register(filters: Filters, signal?: AbortSignal) {
    return unwrap(
      api.get<ApiSuccess<{ rows: WastageRegisterRow[]; total: number }>>("/wastage/register", {
        params: clean(filters),
        signal,
      }),
    );
  },

  async fabrics(search: string, signal?: AbortSignal): Promise<FabricRef[]> {
    return (
      await unwrap(
        api.get<ApiSuccess<{ fabrics: FabricRef[] }>>("/fabrics/options", {
          params: clean({ scope: "all", search, page: 1, pageSize: 30 }),
          signal,
        }),
      )
    ).fabrics;
  },

  /** Adds a fabric on its own (no purchase, no stock). A name already in use returns that fabric. */
  addFabric(input: { name: string; unit: "KG" | "METER" }) {
    return unwrap(api.post<ApiSuccess<{ existing: boolean; fabric: FabricRef }>>("/fabrics", input));
  },

  async setUsedUp({ id, usedUp }: { id: string; usedUp: boolean }): Promise<void> {
    await (usedUp ? api.post(`/wastage/sources/${id}/used-up`, {}) : api.delete(`/wastage/sources/${id}/used-up`));
  },

  /** One submission, one key: a retry after a lost reply returns the same cutting. */
  async cut({ idempotencyKey, ...input }: CutFromWastageInput & { idempotencyKey: string }): Promise<{ id: string }> {
    return (
      await unwrap(
        api.post<ApiSuccess<{ batch: { id: string } }>>("/cutting-batches/from-wastage", input, {
          ...POSTING,
          headers: { "Idempotency-Key": idempotencyKey },
        }),
      )
    ).batch;
  },
};

export const useWastageRegister = (filters: Filters) =>
  useQuery({
    queryKey: wastageSourceKeys.register(filters),
    queryFn: ({ signal }) => wastageSourceApi.register(filters, signal),
    placeholderData: keepPreviousData,
  });

/** A reuse adds a lot with pieces waiting, so cutting, stitching and the register all refresh. */
function useWastageMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient();

  return useMutation({ mutationFn, onSettled: () => queryClient.invalidateQueries() });
}

export const useCutFromWastage = () => useWastageMutation(wastageSourceApi.cut);

export const useSetUsedUp = () => useWastageMutation(wastageSourceApi.setUsedUp);

/** How an offcut reads in a list: the fabric, then the cutting and lot it came from. */
export const sourceLabel = (source: WastageSource) =>
  source.batch
    ? `${source.fabric.name} · ${source.batch.code} · ${source.lot?.lotNumber ?? ""} · ${source.colour}`
    : source.fabric.name;

export interface PickedSource {
  ref: WastageSourceRef;
  label: string;
}

const TABS = [
  { value: "listed" as const, label: "Listed wastage" },
  { value: "fabrics" as const, label: "All fabrics" },
];

const optionClass = (selected: boolean) =>
  cn(
    "flex w-full items-baseline justify-between gap-3 rounded-md px-3 py-2 text-left text-[13px] outline-none",
    "hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
    selected && "bg-primary/10 font-medium",
  );

/**
 * Chooses what recycled pieces are made from: an offcut a cutting left behind ("Listed wastage"), or,
 * for scrap that is on the floor but not on a list, just its fabric ("All fabrics", where a missing
 * fabric can be added on the spot). Adding a fabric keeps everything else typed in the form.
 */
export function WastageSourcePicker({
  id,
  value,
  onChange,
  invalid,
}: {
  id: string;
  value: PickedSource | null;
  onChange: (next: PickedSource | null) => void;
  invalid?: boolean;
}) {
  const { data: user } = useCurrentUser();
  const [tab, setTab] = useState<"listed" | "fabrics">("listed");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [unit, setUnit] = useState<"KG" | "METER">("KG");
  const [addError, setAddError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const term = search.trim();
  const listed = useQuery({
    queryKey: wastageSourceKeys.sources({ search: term }),
    queryFn: ({ signal }) => wastageSourceApi.sources({ search: term, pageSize: 30 }, signal),
    placeholderData: keepPreviousData,
    enabled: tab === "listed",
  });
  const fabrics = useQuery({
    queryKey: wastageSourceKeys.fabrics(term),
    queryFn: ({ signal }) => wastageSourceApi.fabrics(term, signal),
    placeholderData: keepPreviousData,
    enabled: tab === "fabrics",
  });
  const add = useMutation({
    mutationFn: wastageSourceApi.addFabric,
    onSuccess: ({ fabric }) => {
      onChange({ ref: { kind: "FABRIC_REFERENCE", fabricId: fabric.id }, label: `${fabric.name} (scrap, not listed)` });
      setAdding(false);
      setAddError(null);
      void queryClient.invalidateQueries({ queryKey: wastageSourceKeys.all });
    },
    onError: (error) => setAddError(error instanceof ApiError ? error.message : "Could not add the fabric."),
  });
  const canAdd = hasPermission(user, "fabric.manage");
  const selectedId =
    value?.ref.kind === "LISTED_OFFCUT" ? value.ref.cuttingMovementId : (value?.ref.fabricId ?? null);
  const loading = tab === "listed" ? listed.isPending : fabrics.isPending;
  const empty = tab === "listed" ? listed.data?.sources.length === 0 : fabrics.data?.length === 0;
  const exact = fabrics.data?.some((fabric) => fabric.name.toLowerCase() === term.toLowerCase());

  return (
    <div className={cn("grid gap-2 rounded-lg border p-3", invalid && "border-destructive")}>
      <SegmentedControl aria-label="Where the wastage is from" value={tab} options={TABS} onValueChange={setTab} />
      <Input
        id={id}
        type="search"
        aria-label={tab === "listed" ? "Search listed wastage" : "Search all fabrics"}
        placeholder={tab === "listed" ? "Search fabric, lot, cutting or colour" : "Search fabric"}
        className="h-8"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />

      <ul
        role="listbox"
        aria-label={tab === "listed" ? "Listed wastage" : "All fabrics"}
        className="grid max-h-44 gap-0.5 overflow-y-auto"
      >
        {loading ? (
          <li className="px-3 py-2 text-[13px] text-muted-foreground">Loading…</li>
        ) : empty ? (
          <li className="px-3 py-2 text-[13px] text-muted-foreground">
            {tab === "listed"
              ? "No wastage listed. Cuttings list their offcuts here when finalized; or choose the fabric under All fabrics."
              : "No fabric matches."}
          </li>
        ) : tab === "listed" ? (
          listed.data?.sources.map((source) => (
            <li key={source.id}>
              <button
                type="button"
                role="option"
                aria-selected={selectedId === source.id}
                className={optionClass(selectedId === source.id)}
                onClick={() =>
                  onChange({ ref: { kind: "LISTED_OFFCUT", cuttingMovementId: source.id }, label: sourceLabel(source) })
                }
              >
                <span>
                  {source.fabric.name} · {source.colour}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {source.batch?.code} · {source.lot?.lotNumber}
                  {source.season ? ` · ${source.season.name}` : ""}
                </span>
              </button>
            </li>
          ))
        ) : (
          fabrics.data?.map((fabric) => (
            <li key={fabric.id}>
              <button
                type="button"
                role="option"
                aria-selected={selectedId === fabric.id}
                className={optionClass(selectedId === fabric.id)}
                onClick={() =>
                  onChange({
                    ref: { kind: "FABRIC_REFERENCE", fabricId: fabric.id },
                    label: `${fabric.name} (scrap, not listed)`,
                  })
                }
              >
                <span>{fabric.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{fabric.code}</span>
              </button>
            </li>
          ))
        )}
      </ul>

      {tab === "fabrics" && canAdd && term && !exact && !adding ? (
        <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setAdding(true)}>
          <Plus aria-hidden />
          Add fabric “{term}”
        </Button>
      ) : null}
      {tab === "fabrics" && adding ? (
        <div className="grid gap-2 rounded-md bg-muted/40 p-2">
          <p className="text-[13px]">
            Add <span className="font-medium">{term}</span> as a fabric. No purchase or stock is recorded.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              items={[
                { value: "KG", label: "Kilograms" },
                { value: "METER", label: "Metres" },
              ]}
              value={unit}
              onValueChange={(next) => setUnit(next === "METER" ? "METER" : "KG")}
            >
              <SelectTrigger className="h-8 w-36" aria-label="Unit of the new fabric">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="KG">Kilograms</SelectItem>
                <SelectItem value="METER">Metres</SelectItem>
              </SelectContent>
            </Select>
            <Button type="button" size="sm" disabled={add.isPending} onClick={() => add.mutate({ name: term, unit })}>
              {add.isPending ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Add fabric
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
          {addError ? <p className="text-xs text-destructive">{addError}</p> : null}
        </div>
      ) : null}

      <p className="text-[13px]" aria-live="polite">
        {value ? (
          <>
            <span className="text-muted-foreground">From: </span>
            <span className="font-medium">{value.label}</span>{" "}
            <button type="button" className="text-xs text-link hover:underline" onClick={() => onChange(null)}>
              Clear
            </button>
          </>
        ) : (
          <span className="text-muted-foreground">Nothing chosen yet.</span>
        )}
      </p>
    </div>
  );
}
