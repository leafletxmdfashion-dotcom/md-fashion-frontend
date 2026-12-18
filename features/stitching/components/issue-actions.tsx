"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { toast } from "sonner";

import { DeleteDialog } from "@/components/corrections/delete-dialog";
import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { hasPermission } from "@/features/auth/lib/permissions";
import { useSeason } from "@/features/seasons/season-context";

import { useRemoveWastage } from "../api/wastage.api";
import { useDeleteIssue, useDeleteReceipt, useIssue } from "../hooks/use-stitching";
import { issueNumber, receiptNumber } from "../lib/format";
import type { Receipt } from "../types/stitching.types";
import { EditIssueDialog } from "./edit-issue-dialog";
import { ReceiveDialog } from "./receive-dialog";

// Called from the issue list's row menu (stitching-page.tsx) and the issue sheet (issue-sheet.tsx),
// so an action is the same dialog wherever it is started.

/** Something to do to one stitching issue, or to one of its receipts. */
export type IssueAction =
  | { kind: "receive" | "edit" | "delete"; issueId: string; number: number }
  | { kind: "delete-wastage"; entryId: string; code: string }
  | { kind: "edit-receipt"; issueId: string; receipt: Receipt }
  | { kind: "delete-receipt"; issueId: string; receipt: { id: string; number: number } };

/** What the signed-in person may do to stitching issues. The server checks each again. */
export function useIssueAbilities() {
  const { data: user } = useCurrentUser();

  return {
    receive: hasPermission(user, "stitching.receive"),
    // Edit & delete, or Fix own entries (the server checks whose entry it is).
    correct: hasPermission(user, "stitching.reverse") || hasPermission(user, "corrections.self"),
    // A receipt pays people: correcting it needs Edit & delete itself.
    editReceipt: hasPermission(user, "stitching.reverse"),
  };
}

/** The dialog for the action in hand; nothing when there is none. */
export function IssueActionDialogs({ action, onClose }: { action: IssueAction | null; onClose: () => void }) {
  const season = useSeason();
  const queryClient = useQueryClient();
  const deleteIssue = useDeleteIssue();
  const removeWastage = useRemoveWastage();
  const deleteReceipt = useDeleteReceipt();
  // Receiving and editing work on the whole issue; deleting only needs its number.
  const needsIssue = action?.kind === "receive" || action?.kind === "edit" || action?.kind === "edit-receipt";
  const query = useIssue(needsIssue ? action.issueId : undefined, season?.archive ? season.season?.id : undefined);
  const failed = needsIssue && query.isError;

  useEffect(() => {
    if (!failed) return;

    toast.error("Could not open this issue. Try again.");
    onClose();
  }, [failed, onClose]);

  if (!action) return null;

  const close = (open: boolean) => (open ? undefined : onClose());

  if (action.kind === "delete") {
    const number = issueNumber(action.number);

    return (
      <DeleteDialog
        kind="stitching-issue"
        id={action.issueId}
        title={`Delete issue ${number}?`}
        confirmLabel="Delete issue"
        onOpenChange={close}
        onDelete={async (reason, correction) => {
          await deleteIssue.mutateAsync({ id: action.issueId, reason, ...correction });
          toast.success(`${number} deleted. Its pieces are waiting for stitching again.`);
          onClose();
        }}
        onUndone={(count) => {
          toast.success(`${number} and ${count - 1} linked entries deleted.`);
          void queryClient.invalidateQueries();
          onClose();
        }}
      />
    );
  }

  if (action.kind === "delete-wastage") {
    return (
      <DeleteDialog
        kind="wastage-entry"
        id={action.entryId}
        title={`Delete ${action.code}?`}
        confirmLabel="Delete entry"
        onOpenChange={close}
        onDelete={async (reason) => {
          await removeWastage.mutateAsync({ id: action.entryId, reason });
          toast.success(`${action.code} deleted. Its lot is cancelled and the issue undone.`);
          onClose();
        }}
        onUndone={(count) => {
          toast.success(`${action.code} and ${count - 1} linked entries deleted.`);
          void queryClient.invalidateQueries();
          onClose();
        }}
      />
    );
  }

  if (action.kind === "delete-receipt") {
    const number = receiptNumber(action.receipt.number);

    return (
      <DeleteDialog
        kind="stitching-receipt"
        id={action.receipt.id}
        title={`Delete receipt ${number}?`}
        confirmLabel="Delete receipt"
        onOpenChange={close}
        onDelete={async (reason, correction) => {
          await deleteReceipt.mutateAsync({ id: action.receipt.id, reason, ...correction });
          toast.success(`${number} deleted. Its pieces are back with the team; its pay was taken back.`);
          onClose();
        }}
        onUndone={(count) => {
          toast.success(`${number} and ${count - 1} linked entries deleted.`);
          void queryClient.invalidateQueries();
          onClose();
        }}
      />
    );
  }

  const issue = query.data;

  // Loaded in a moment (usually already cached by the list or the sheet).
  if (!issue) return null;

  if (action.kind === "edit") return <EditIssueDialog key={issue.id} issue={issue} onOpenChange={close} />;

  return (
    <ReceiveDialog
      key={action.kind === "edit-receipt" ? action.receipt.id : issue.id}
      issue={issue}
      editing={action.kind === "edit-receipt" ? action.receipt : undefined}
      onOpenChange={close}
    />
  );
}
