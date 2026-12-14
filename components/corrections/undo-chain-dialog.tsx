"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, TriangleAlert } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api-client";

import { correctionKeys, correctionsApi, type Impact } from "./corrections.api";
import { EffectList, RecordList } from "./record-list";

/**
 * Undo everything: deletes the record and every entry built on it, in one go. A danger step, so it
 * lists every entry and what changes, and only runs after the record's number is typed.
 */
export function UndoChainDialog({
  kind,
  id,
  impact,
  onOpenChange,
  onDone,
}: {
  kind: string;
  id: string;
  impact: Impact;
  onOpenChange: (open: boolean) => void;
  onDone: (count: number) => void;
}) {
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const number = impact.record.number;
  const count = impact.chain.length;
  const undo = useMutation({
    mutationFn: () =>
      correctionsApi.undoChain(kind, id, {
        token: impact.chainToken,
        reason: reason.trim() || null,
      }),
    onSuccess: (done) => onDone(done),
    // The list changed since it was shown (someone added or removed an entry): load it again.
    onError: () =>
      void queryClient.invalidateQueries({
        queryKey: correctionKeys.impact(kind, id),
      }),
  });

  return (
    <Dialog open onOpenChange={(open) => !undo.isPending && onOpenChange(open)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-destructive-soft text-destructive">
              <TriangleAlert aria-hidden className="size-4" />
            </span>
            <div>
              <DialogTitle>
                Undo {impact.record.label} and {count} {count === 1 ? "entry" : "entries"} built on it
              </DialogTitle>
              <DialogDescription>
                All of these are deleted together, newest work first. This cannot be reversed in one step; each entry
                would have to be entered again.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="grid gap-4">
          <section className="grid gap-2" aria-label="Entries that will be deleted">
            <h3 className="text-[13px] font-semibold">Deleted, in this order</h3>
            <RecordList records={[...impact.chain, impact.record]} />
          </section>

          {impact.chainEffects.length ? (
            <section className="grid gap-2 rounded-md border border-destructive/30 bg-destructive-soft/40 p-3">
              <h3 className="text-[13px] font-semibold text-destructive">What changes</h3>
              <EffectList effects={impact.chainEffects} />
            </section>
          ) : null}

          <div className="grid gap-1.5">
            <Label htmlFor="undo-reason">Reason (optional)</Label>
            <Textarea
              id="undo-reason"
              value={reason}
              maxLength={500}
              rows={2}
              onChange={(event) => setReason(event.target.value)}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="undo-confirm">
              Type <span className="font-mono font-semibold">{number}</span> to confirm
            </Label>
            <Input
              id="undo-confirm"
              aria-label={`Type ${number} to confirm`}
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>

          {undo.error ? (
            <FormAlert>
              {undo.error instanceof ApiError ? undo.error.message : "Something went wrong. Please try again."}
            </FormAlert>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={undo.isPending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={typed.trim() !== number || undo.isPending}
            onClick={() => undo.mutate()}
          >
            {undo.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
            Undo everything
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
