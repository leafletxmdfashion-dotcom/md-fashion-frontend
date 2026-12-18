"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2, PackageMinus, Save, Scissors, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { BlockedDialog } from "@/components/corrections/blocked-dialog";
import { DeleteDialog } from "@/components/corrections/delete-dialog";
import { FormAlert } from "@/components/form/form-alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { useFabric, useFabricOptions } from "@/features/fabric/hooks/use-fabric";
import { ApiError } from "@/lib/api-client";

import { productionKeys } from "../api/production.api";
import {
  useArticleOptions,
  useCreateLot,
  useDeleteBatch,
  useDeleteCutting,
  useFinalizeBatch,
  useIssueBatch,
  useLots,
  useSaveBatch,
} from "../hooks/use-production";
import { calculateBatch, parseScaled, type Issue } from "../lib/cutting-calc";
import { cutNumber, kgText, microKgText, type QtyUnit } from "../lib/format";
import {
  calcInputsOf,
  draftPayloadOf,
  inchIssues,
  markerValuesOf,
  nameKey,
  onRows,
  rowResultsOf,
  sizeValuesOf,
  stepOf,
  STEPS,
  type CuttingFormValues,
  type StepId,
} from "../lib/form-model";
import type { Article, Batch, LotListItem } from "../types/production.types";
import { ButtonLink, Figure } from "./form-parts";
import { StepDetails } from "./step-details";
import { StepMarker } from "./step-marker";
import { SummaryAside, type Blocker } from "./step-review";
import { StepThaan } from "./step-thaan";

export type FormMode = { kind: "new" } | { kind: "edit"; batch: Batch };

type Intent = "save" | "issue" | "finalize";

/** "Enter …", "Add …", "Choose …" problems are noise until the operator tries to save or post. */
const isRequiredIssue = (message: string) => /^(Enter|Add|Choose) /.test(message);

const lotKey = (lotNumber: string) => lotNumber.trim().toLowerCase();

/** Server field paths → form field paths (the lot API nests the draft under `cutting`). */
function formPathOf(path: string): string {
  if (path === "article" || path.startsWith("article.")) return "articleName";

  return path.replace(/^cutting\./, "");
}

function Section({ id, index, children }: { id: StepId; index: number; children: React.ReactNode }) {
  const section = STEPS[index]!;

  return (
    <section id={`section-${id}`} aria-labelledby={`section-${id}-title`} className="grid scroll-mt-20 gap-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-[13px] font-semibold text-primary-foreground tabular-nums"
        >
          {index + 1}
        </span>
        <div>
          <h2 id={`section-${id}-title`} className="text-base font-semibold">
            {section.title}
          </h2>
          <p className="text-[13px] text-muted-foreground">{section.description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

export function CuttingForm({ mode, defaultValues }: { mode: FormMode; defaultValues: CuttingFormValues }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: user } = useCurrentUser();
  const form = useForm<CuttingFormValues>({ defaultValues });
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"finalize" | "delete" | "correct" | "remove" | null>(null);
  const [blocked, setBlocked] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState<Intent | "delete" | null>(null);
  // Saved, and the page is on its way to the record: the store figure refreshing behind the form
  // (already lower by what this cutting took) must not be checked against the same Thaan again.
  const [settled, setSettled] = useState(false);
  const locked = busy !== null || settled;
  const topRef = useRef<HTMLDivElement>(null);

  const createLot = useCreateLot();
  const saveBatch = useSaveBatch();
  const issue = useIssueBatch();
  const finalize = useFinalizeBatch();
  const deleteBatch = useDeleteBatch();
  const deleteCutting = useDeleteCutting();
  const articles = useArticleOptions();
  const fabrics = useFabricOptions();
  const openLots = useLots({ status: "DRAFT,ACTIVE", page: 1, pageSize: 100 });

  // Re-render on every edit so the calculation is always live; read the typed values afterwards.
  useWatch({ control: form.control });

  const values = form.getValues();
  const batch = mode.kind === "edit" ? mode.batch : null;
  // A finalized cutting open in the form is being corrected: saving replaces its posting.
  const correcting = batch?.status === "FINALIZED";
  const fabricId = batch ? batch.lot.fabric.id : values.fabricId;
  const selectedFabric = fabrics.data?.find((option) => option.id === fabricId);
  // Cutting counts in the fabric's own unit: kg, or metres for fabric bought by the metre.
  const unit: QtyUnit = (batch?.lot.fabric.unit ?? selectedFabric?.unit) === "METER" ? "METER" : "KG";
  const inputs = calcInputsOf(values, unit);
  const calc = calculateBatch(inputs.marker, inputs.colours);
  // The calculator speaks in colours and their Thaan; the form shows one row per Thaan.
  const calcIssues = onRows(calc.issues, inputs);
  const calcWarnings = onRows(calc.warnings, inputs);
  const canSeeCost = hasPermission(user, "costing.view");
  const fabric = useFabric(canSeeCost && fabricId ? fabricId : undefined);

  const can = {
    issue: hasPermission(user, "cutting.issue"),
    finalize: hasPermission(user, "cutting.finalize"),
    defaults: hasPermission(user, "production.manage"),
    // Edit & delete, or Fix own entries (the server checks whose entry it is).
    remove: hasPermission(user, "cutting.reverse") || hasPermission(user, "corrections.self"),
  };

  // Correcting: what this cutting used comes back to the store before it is issued again.
  const ownKg = correcting
    ? (parseScaled(batch.posted?.consumedKg ?? "0", 6) ?? 0n) + (parseScaled(batch.posted?.wastageKg ?? "0", 6) ?? 0n)
    : 0n;
  const storeKg = selectedFabric ? (parseScaled(String(selectedFabric.balance), 6) ?? 0n) + ownKg : null;
  const allRolls = values.rolls;

  const toIssueKg = settled
    ? 0n
    : allRolls.reduce((sum, roll) => (roll.status === "DRAFT" ? sum + (parseScaled(roll.issuedKg, 6) ?? 0n) : sum), 0n);

  const pendingRolls = allRolls.filter((roll) => roll.status === "DRAFT" && roll.issuedKg.trim()).length;

  const matchedLot: LotListItem | undefined =
    !batch && values.lotNumber.trim()
      ? openLots.data?.lots.find((lot) => lotKey(lot.lotNumber) === lotKey(values.lotNumber))
      : undefined;

  const matchedArticle: Article | undefined =
    !batch && !matchedLot && values.articleName.trim()
      ? articles.data?.find((article) => nameKey(article.name) === nameKey(values.articleName))
      : undefined;

  // Typing an open lot's number adds this cutting to it: its item and fabric come along.
  const matchedLotId = matchedLot?.id;

  useEffect(() => {
    const lot = openLots.data?.lots.find((item) => item.id === matchedLotId);

    if (!lot) return;

    form.setValue("articleName", lot.article.name);
    form.setValue("fabricId", lot.fabric.id);
  }, [matchedLotId, openLots.data, form]);

  // An item's saved measurements fill in, unless they were already edited here.
  const articleKey = nameKey(values.articleName);

  useEffect(() => {
    if (batch || !articleKey) return;

    const article = articles.data?.find((item) => nameKey(item.name) === articleKey);

    if (!article) return;

    if (article.defaultFabric && !form.getValues("fabricId")) form.setValue("fabricId", article.defaultFabric.id);

    if (article.defaultMarker && !form.getFieldState("marker").isDirty && !form.getFieldState("sizes").isDirty) {
      form.setValue("marker", markerValuesOf(article.defaultMarker));
      form.setValue("sizes", sizeValuesOf(article.defaultMarker.sizes));
    }
  }, [articleKey, articles.data, batch, form]);

  // Unsaved work is never dropped silently.
  const dirty = form.formState.isDirty;

  useEffect(() => {
    if (!dirty) return;

    const warn = (event: BeforeUnloadEvent) => event.preventDefault();

    window.addEventListener("beforeunload", warn);

    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Problems the calculator cannot see: the lot itself, and what posting needs.
  const formIssues: Issue[] = [];

  if (!batch && !values.lotNumber.trim()) formIssues.push({ path: "lotNumber", message: "Enter the lot number." });

  if (!batch && !values.articleName.trim()) formIssues.push({ path: "articleName", message: "Enter the item / design." });

  if (!batch && !values.fabricId) formIssues.push({ path: "fabricId", message: "Choose a fabric." });

  formIssues.push(...inchIssues(values));

  const masterIssues: Issue[] = values.cuttingMasterId
    ? []
    : [{ path: "cuttingMasterId", message: "Choose the cutting master." }];

  const finalizeIssues = [...formIssues, ...calcIssues, ...masterIssues];

  const issueIssues = [
    ...formIssues,
    ...masterIssues,
    ...calcIssues.filter((item) => /(colour|issuedKg|returnedKg)$/.test(item.path)),
  ];

  const issueMap = new Map<string, string>();

  for (const item of attempted ? finalizeIssues : [...formIssues, ...calcIssues]) {
    if (!issueMap.has(item.path)) issueMap.set(item.path, item.message);
  }

  const errorAt = (path: string) => {
    const message = issueMap.get(path);
    const visible = message !== undefined && (attempted || !isRequiredIssue(message));

    return serverErrors[path] ?? (visible ? message : undefined);
  };

  const scrollTo = (id: StepId) =>
    document.getElementById(`section-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const fail = (apiError: ApiError | null, toFormPath: (path: string) => string) => {
    const details = Object.fromEntries(
      Object.entries(apiError?.details ?? {}).map(([key, messages]) => [toFormPath(formPathOf(key)), messages[0] ?? ""]),
    );

    const first = STEPS.find((item) => Object.keys(details).some((path) => stepOf(path) === item.id));

    setServerErrors(details);
    setFormError(apiError?.message ?? "Something went wrong. Please try again.");

    if (first) scrollTo(first.id);
    else topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /** Saves the form (creating the cutting, and the lot if new), then runs the requested posting. */
  const run = async (intent: Intent) => {
    setFormError(null);
    setServerErrors({});
    setBusy(intent);

    const { draft, toFormPath } = draftPayloadOf(values);

    try {
      let saved: Batch | null;

      // One request per action: the server saves (or creates) and posts in one transaction,
      // so a failed posting leaves nothing half done and the form stays as typed.
      if (!batch) {
        const created = await createLot.mutateAsync({
          lotNumber: values.lotNumber.trim(),
          article: matchedArticle
            ? { id: matchedArticle.id }
            : { name: (matchedLot?.article.name ?? values.articleName).trim(), code: null },
          fabricId: values.fabricId,
          productionDate: values.cuttingDate,
          targetQuantity: null,
          notes: null,
          cutting: draft,
          action: intent === "save" ? undefined : intent,
        });

        saved = created.batch;
      } else {
        const edits = form.formState.isDirty ? draft : undefined;

        if (intent === "issue") saved = await issue.mutateAsync({ id: batch.id, cutting: edits });
        else if (intent === "finalize") saved = await finalize.mutateAsync({ id: batch.id, cutting: edits });
        else saved = await saveBatch.mutateAsync({ id: batch.id, ...draft });
      }

      if (!saved) return;

      queryClient.setQueryData(productionKeys.batch(saved.id), saved);
      form.reset(form.getValues());
      setSettled(true);

      if (correcting) {
        toast.success(`${cutNumber(saved.number)} corrected: ${saved.posted?.acceptedPieces ?? 0} pieces cut.`);
        // The corrected cutting may be a new record under the same number.
        router.replace(`/cutting/${saved.id}`);

        return;
      }

      toast.success(
        intent === "finalize"
          ? `${cutNumber(saved.number)} finalized: ${saved.posted?.acceptedPieces ?? 0} pieces cut.`
          : intent === "issue"
            ? `${cutNumber(saved.number)}: fabric issued to cutting.`
            : `${cutNumber(saved.number)} saved as a draft.`,
      );

      if (!batch) router.replace(`/cutting/${saved.id}`);
    } catch (error) {
      // Stitching holds more than the change leaves: name the issues to deal with first.
      if (error instanceof ApiError && error.code === "BLOCKED") setBlocked(error);
      else fail(error instanceof ApiError ? error : null, toFormPath);
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  };

  /** Marks every problem in `issues` and scrolls to the first; true when there are none. */
  const check = (issues: Issue[]) => {
    if (issues.length === 0) return true;

    setAttempted(true);

    const first = STEPS.find((item) => issues.some((issue) => stepOf(issue.path) === item.id));

    if (first) scrollTo(first.id);

    toast.error("Some details are missing. They are marked in red.");

    return false;
  };

  const save = () => {
    if (!check(formIssues)) return;

    void run("save");
  };

  const onDelete = async () => {
    if (!batch) return;

    setBusy("delete");

    try {
      await deleteBatch.mutateAsync(batch.id);
      form.reset(form.getValues());
      toast.success(`${cutNumber(batch.number)} deleted.`);
      router.replace("/cutting");
    } catch (error) {
      fail(error instanceof ApiError ? error : null, (path) => path);
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  };

  const blockers: Blocker[] = [...new Map(finalizeIssues.map((item) => [item.message, item])).values()].map(
    (item) => ({ step: stepOf(item.path), message: item.message }),
  );

  const stepProps = { form, calc, errorAt, unit };

  const buttons = (vertical: boolean) =>
    correcting ? (
      <>
        <Button
          type="button"
          className={vertical ? "w-full" : undefined}
          disabled={locked}
          onClick={() => (check(finalizeIssues) ? setConfirm("correct") : undefined)}
        >
          {busy === "save" ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
          Save changes
        </Button>
        <ButtonLink href={`/cutting/${batch.id}`} variant="outline" className={vertical ? "w-full" : undefined}>
          Cancel
        </ButtonLink>
      </>
    ) : (
    <>
      {can.finalize ? (
        <Button
          type="button"
          className={vertical ? "w-full" : undefined}
          disabled={locked}
          onClick={() => (check(finalizeIssues) ? setConfirm("finalize") : undefined)}
        >
          {busy === "finalize" ? <Loader2 className="animate-spin" aria-hidden /> : <Scissors aria-hidden />}
          Finalize cutting
        </Button>
      ) : null}
      {can.issue && (pendingRolls > 0 || !batch) ? (
        <Button
          type="button"
          variant="outline"
          className={vertical ? "w-full" : undefined}
          disabled={locked}
          onClick={() => (check(issueIssues) ? void run("issue") : undefined)}
        >
          {busy === "issue" ? <Loader2 className="animate-spin" aria-hidden /> : <PackageMinus aria-hidden />}
          Issue fabric
        </Button>
      ) : null}
      <Button type="button" variant="outline" className={vertical ? "w-full" : undefined} disabled={locked} onClick={save}>
        {busy === "save" ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />}
        Save draft
      </Button>
      {batch?.status === "DRAFT" ? (
        <Button
          type="button"
          variant="ghost"
          className={vertical ? "w-full" : undefined}
          disabled={locked}
          onClick={() => setConfirm("delete")}
        >
          <Trash2 aria-hidden />
          Delete draft
        </Button>
      ) : null}
      {batch?.status === "ISSUED" && can.remove ? (
        <Button
          type="button"
          variant="ghost"
          className={vertical ? "w-full" : undefined}
          disabled={locked}
          onClick={() => setConfirm("remove")}
        >
          <Trash2 aria-hidden />
          Delete cutting
        </Button>
      ) : null}
    </>
  );

  return (
    <div
      ref={topRef}
      className="grid w-full scroll-mt-20 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]"
    >
      <div className="grid min-w-0 gap-10">
        {formError ? <FormAlert>{formError}</FormAlert> : null}

        <Section id="details" index={0}>
          <StepDetails
            {...stepProps}
            locked={batch !== null}
            openLots={openLots.data?.lots ?? []}
            matchedLot={matchedLot}
            matchedArticle={matchedArticle}
            fabrics={fabrics.data ?? []}
            storeKg={storeKg}
          />
        </Section>

        <Section id="marker" index={1}>
          <StepMarker {...stepProps} canSaveDefault={can.defaults} />
        </Section>

        <Section id="thaan" index={2}>
          <StepThaan
            {...stepProps}
            storeKg={storeKg}
            toIssueKg={toIssueKg}
            fabricName={selectedFabric?.name ?? null}
            results={rowResultsOf(inputs, calc)}
            warnings={calcWarnings}
          />
        </Section>
      </div>

      <div className="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
        <SummaryAside
          unit={unit}
          calc={calc}
          warnings={calcWarnings}
          blockers={blockers}
          onGoTo={(id) => {
            setAttempted(true);
            scrollTo(id);
          }}
          fabricRate={canSeeCost ? (fabric.data?.avgRate ?? null) : null}
          storeKg={storeKg}
          toIssueKg={toIssueKg}
          actions={
            <div className="hidden gap-2 border-t pt-3 lg:grid">
              {buttons(true)}
              {dirty ? <p className="text-center text-xs text-warning">Unsaved changes</p> : null}
            </div>
          }
        />
      </div>

      {/* Phones and tablets: the actions stay reachable at the bottom while scrolling. */}
      <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-2 rounded-t-lg border border-b-0 bg-background/95 px-3 py-3 shadow-[0_-4px_12px_-8px_rgb(0_0_0/0.25)] backdrop-blur lg:hidden">
        <p className="text-[13px] text-muted-foreground" aria-live="polite">
          <strong className="text-foreground tabular-nums">{calc.totals.acceptedPieces}</strong> pieces ·{" "}
          {calc.totals.confirmedPala} Pala
          {dirty ? <span className="ml-2 text-warning">Unsaved</span> : null}
        </p>
        <div className="ml-auto flex flex-row-reverse flex-wrap gap-2">{buttons(false)}</div>
      </div>

      <Dialog open={confirm === "finalize"} onOpenChange={(open) => (open ? null : setConfirm(null))}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Finalize cutting?</DialogTitle>
            <DialogDescription>
              Issues any Thaan still in the store, posts consumption and wastage, makes the cut pieces available for
              stitching, and books fabric cost and the cutting master&apos;s earning. It can still be edited or deleted
              afterwards.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/40 p-3 sm:grid-cols-3">
            <Figure label="Issued" value={microKgText(calc.totals.issuedKg, unit)} />
            <Figure label="Consumed" value={microKgText(calc.totals.consumedKg, unit)} />
            <Figure label="Returned" value={microKgText(calc.totals.returnedKg, unit)} />
            <Figure
              label="Wastage"
              value={microKgText(calc.totals.wastageKg, unit)}
              tone={calc.totals.wastageKg > 0n ? "warning" : "default"}
            />
            <Figure label="Pala" value={String(calc.totals.confirmedPala)} />
            <Figure label="Pieces" value={String(calc.totals.acceptedPieces)} />
          </dl>
          {calcWarnings.length > 0 ? (
            <ul className="grid gap-1 text-[13px] text-warning">
              {calcWarnings.map((warning) => (
                <li key={warning.path}>{warning.message}</li>
              ))}
            </ul>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              Keep editing
            </Button>
            <Button type="button" disabled={locked} onClick={() => void run("finalize")}>
              {busy === "finalize" ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Finalize
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Impact review: what the cutting posted, and what it will post instead. */}
      <Dialog open={confirm === "correct"} onOpenChange={(open) => (open ? null : setConfirm(null))}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Save changes to {batch ? cutNumber(batch.number) : "this cutting"}?</DialogTitle>
            <DialogDescription>
              Its fabric, cost and cutting pay are taken back and posted again from these figures, on the same cutting
              number. Pieces already in stitching stay there. The earlier version stays in the history.
            </DialogDescription>
          </DialogHeader>
          <table className="w-full text-[13px]">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-medium">&nbsp;</th>
                <th className="py-1 text-right font-medium">Now</th>
                <th className="py-1 text-right font-medium">After saving</th>
              </tr>
            </thead>
            <tbody className="divide-y border-y tabular-nums">
              {[
                ["Issued", kgText(batch?.posted?.issuedKg, unit), microKgText(calc.totals.issuedKg, unit)],
                ["Consumed", kgText(batch?.posted?.consumedKg, unit), microKgText(calc.totals.consumedKg, unit)],
                ["Wastage", kgText(batch?.posted?.wastageKg, unit), microKgText(calc.totals.wastageKg, unit)],
                ["Pala", String(batch?.posted?.pala ?? "—"), String(calc.totals.confirmedPala)],
                ["Pieces", String(batch?.posted?.acceptedPieces ?? "—"), String(calc.totals.acceptedPieces)],
              ].map(([label, now, after]) => (
                <tr key={label}>
                  <th className="py-1.5 text-left font-normal text-muted-foreground">{label}</th>
                  <td className="py-1.5 text-right">{now}</td>
                  <td className={`py-1.5 text-right font-medium ${now === after ? "" : "text-warning"}`}>{after}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              Keep editing
            </Button>
            <Button type="button" disabled={locked} onClick={() => void run("save")}>
              {busy === "save" ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BlockedDialog error={blocked} onClose={() => setBlocked(null)} />

      {/* Fabric already issued: deleting sends it back to the store (previewed by the server). */}
      {confirm === "remove" && batch ? (
        <DeleteDialog
          kind="cutting-batch"
          id={batch.id}
          title={`Delete cutting ${cutNumber(batch.number)}?`}
          confirmLabel="Delete cutting"
          onOpenChange={(open) => (open ? undefined : setConfirm(null))}
          onDelete={async (reason, season) => {
            await deleteCutting.mutateAsync({ id: batch.id, reason, ...season });
            form.reset(form.getValues());
            toast.success(`${cutNumber(batch.number)} deleted. Its fabric is back in the store.`);
            router.replace("/cutting");
          }}
        />
      ) : null}

      <Dialog open={confirm === "delete"} onOpenChange={(open) => (open ? null : setConfirm(null))}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete this draft?</DialogTitle>
            <DialogDescription>Nothing has been issued from the store yet, so deleting leaves no trace in stock.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              Keep draft
            </Button>
            <Button type="button" variant="destructive" disabled={locked} onClick={() => void onDelete()}>
              {busy === "delete" ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Delete draft
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
