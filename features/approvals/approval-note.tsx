"use client";

import { ShieldCheck } from "lucide-react";

import { useCurrentUser } from "@/features/auth/hooks/use-current-user";
import { useSettings, type Settings } from "@/features/settings/settings.api";

export type ApprovalKind = "reversal" | "adjustment";

type Rules = Pick<Settings, "approveAdjustments" | "approveReversals">;

/** Mirrors approvalGate in md_backend: the Owner never waits; otherwise the matching rule decides. */
export function needsApproval(roleKey: string | undefined, rules: Rules | undefined, kind: ApprovalKind): boolean {
  if (!roleKey || !rules || roleKey === "OWNER") return false;

  return kind === "adjustment" ? rules.approveAdjustments : rules.approveReversals;
}

/** True when the approval rules send this person's reversal or adjustment to an approver. */
export function useNeedsApproval(kind: ApprovalKind): boolean {
  const { data: user } = useCurrentUser();
  const { data: settings } = useSettings();

  return needsApproval(user?.role.key, settings, kind);
}

/** Says the action becomes a request; renders nothing when it goes straight through. */
export function ApprovalNote({ kind }: { kind: ApprovalKind }) {
  if (!useNeedsApproval(kind)) return null;

  return (
    <p className="flex items-start gap-1.5 text-[13px] text-muted-foreground">
      <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      Needs approval: this goes to an approver, and nothing changes until they accept it.
    </p>
  );
}
