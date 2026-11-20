"use client";

import { toast } from "sonner";

import { ApprovalRequested } from "@/lib/api-client";

/**
 * A reversal or adjustment the approval rules held: says so and closes the form. Returns true when
 * that is what happened, so the caller skips its own error handling.
 */
export function handledAsApproval(caught: unknown, done: () => void): boolean {
  if (!(caught instanceof ApprovalRequested)) return false;

  toast.success(`Sent for approval: ${caught.approval.title}`, {
    description: "Nothing changes until an approver accepts it in Approvals.",
  });
  done();

  return true;
}
