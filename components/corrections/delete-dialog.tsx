"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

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
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api-client";

import { correctionKeys, correctionsApi } from "./corrections.api";
import { EffectList, RecordList } from "./record-list";
import { UndoChainDialog } from "./undo-chain-dialog";

/**
 * Delete one record. First shows what will change (or what stops it), from the server's preview;
 * when later entries depend on it, offers Undo everything to those allowed.
 */
export function DeleteDialog({
  kind,
  id,
  title,
  confirmLabel,
  onDelete,
  onOpenChange,
  onUndone,
}: {
  kind: string;
  id: string;
  title: string;
  confirmLabel: string;
  /**
   * The area's own delete; reason is optional (null when left empty). For a record of an ended
   * season `season.currentSeason` is set and the reason is given: pass both on to the delete call.
   */
  onDelete: (reason: string | null, season: { currentSeason?: true }) => Promise<void>;
  onOpenChange: (open: boolean) => void;
  /** After Undo everything removed `count` entries (the record included). */
  onUndone?: (count: number) => void;
}) {
  const [reason, setReason] = useState("");
  const [undoing, setUndoing] = useState(false);
  const impact = useQuery({
    queryKey: correctionKeys.impact(kind, id),
    queryFn: ({ signal }) => correctionsApi.impact(kind, id, signal),
  });
  const data = impact.data;
  // A closed season is never rewritten: its record is corrected by a posting in the open season.
  const closed = data?.seasonCorrection ?? null;
  const canCorrect = !closed || (closed.allowed && closed.openSeason !== null);
  const remove = useMutation({
    mutationFn: () => onDelete(reason.trim() || null, closed ? { currentSeason: true } : {}),
    // Something new may depend on it now: show the fresh picture.
    onError: () => void impact.refetch(),
  });

  if (undoing && impact.data) {
    return (
      <UndoChainDialog
        kind={kind}
        id={id}
        impact={impact.data}
        onOpenChange={(open) => (open ? undefined : setUndoing(false))}
        onDone={(count) => {
          onUndone?.(count);
          onOpenChange(false);
        }}
      />
    );
  }

  const hardReasons = new Map(data?.hardBlockers.map((item) => [`${item.kind}:${item.id}`, item.reason]));

  return (
    <Dialog open onOpenChange={(open) => !remove.isPending && onOpenChange(open)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {data && !data.deletable ? "Can't delete yet" : closed ? "Correct in current season" : title}
          </DialogTitle>
          <DialogDescription>
            {!data
              ? "Checking what this changes…"
              : !data.deletable
                ? closed
                  ? "Later entries use it. Correct or delete them first."
                  : "Later entries use it. Change or delete them first, or undo everything together."
                : closed
                  ? `${data.record.number} belongs to the ended season ${closed.season}. That season keeps the figures it closed with.`
                  : "This will:"}
          </DialogDescription>
        </DialogHeader>

        {impact.isPending ? (
          <div className="grid gap-2" aria-busy="true">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : impact.isError ? (
          <FormAlert>
            {impact.error instanceof ApiError ? impact.error.message : "Couldn't check this record. Please try again."}
          </FormAlert>
        ) : data!.deletable ? (
          <div className="grid gap-4">
            {closed && !closed.allowed ? (
              <FormAlert>You need this area&apos;s Edit &amp; delete permission to correct a closed season&apos;s record.</FormAlert>
            ) : closed && closed.openSeason === null ? (
              <FormAlert>
                No season is open today. <Link href="/seasons" className="underline">Start a season</Link> first, then
                correct this record.
              </FormAlert>
            ) : closed ? (
              <p className="text-[13px] text-muted-foreground">
                Posted today in <span className="font-medium text-foreground">{closed.openSeason}</span>, the correction will:
              </p>
            ) : null}
            <EffectList effects={data!.effects} />
            {canCorrect ? (
              <div className="grid gap-1.5">
                <Label htmlFor="delete-reason">{closed ? "Reason" : "Reason (optional)"}</Label>
                <Textarea
                  id="delete-reason"
                  value={reason}
                  maxLength={500}
                  rows={2}
                  required={Boolean(closed)}
                  aria-describedby={closed ? "delete-reason-hint" : undefined}
                  onChange={(event) => setReason(event.target.value)}
                />
                {closed ? (
                  <p id="delete-reason-hint" className="text-xs text-muted-foreground">
                    Kept with the correction, so anyone reading {closed.season} later can see why.
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="grid gap-3">
            <RecordList records={data!.blockers} />
            {data!.hardBlockers.length ? (
              <div className="grid gap-2">
                <p className="text-[13px] font-medium">These can&apos;t be undone from here:</p>
                <RecordList records={data!.hardBlockers} reasons={hardReasons} />
              </div>
            ) : null}
          </div>
        )}

        {remove.error ? (
          <FormAlert>
            {remove.error instanceof ApiError ? remove.error.message : "Something went wrong. Please try again."}
          </FormAlert>
        ) : null}

        <DialogFooter>
          <Button variant="outline" disabled={remove.isPending} onClick={() => onOpenChange(false)}>
            {data && !data.deletable ? "Close" : "Cancel"}
          </Button>
          {data?.deletable && !canCorrect ? null : data?.deletable ? (
            <Button
              variant="destructive"
              disabled={remove.isPending || (closed !== null && reason.trim().length < 3)}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
              {closed ? "Correct in current season" : confirmLabel}
            </Button>
          ) : data && data.canUndoChain && !data.hardBlockers.length ? (
            <Button variant="destructive" onClick={() => setUndoing(true)}>
              Undo everything…
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
