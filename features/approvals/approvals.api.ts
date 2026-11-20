"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

// Mirrors md_backend/src/modules/approvals.

export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

export interface ApprovalRequest {
  id: string;
  number: number;
  type: string;
  typeLabel: string;
  targetId: string;
  /** The record, e.g. "FI-0011 · Jersey 40 kg". */
  title: string;
  /** Old → new, e.g. "Posted → Reversed (stock −40 kg)". */
  change: string;
  reason: string;
  status: ApprovalStatus;
  requestedBy: { id: string; name: string };
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  comment: string | null;
  /** Why the last approval attempt failed; the request is still pending. */
  lastError: string | null;
}

export interface ApprovalPage {
  requests: ApprovalRequest[];
  total: number;
  counts: Record<ApprovalStatus | "ALL", number>;
  /** Approvers see every request; others only their own. */
  canDecide: boolean;
}

const keys = {
  list: (filters: object) => ["approvals", "list", filters] as const,
  pending: ["approvals", "pending-count"] as const,
};

export const useApprovals = (filters: { status?: string; page: number; pageSize: number }) =>
  useQuery({
    queryKey: keys.list(filters),
    queryFn: ({ signal }) =>
      unwrap(
        api.get<ApiSuccess<ApprovalPage>>("/approvals", {
          params: Object.fromEntries(
            Object.entries(filters).filter(([, value]) => value !== undefined && value !== ""),
          ),
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
  });

/** Requests waiting on this person: to decide (approvers) or their own. */
export const usePendingApprovals = () =>
  useQuery({
    queryKey: keys.pending,
    queryFn: async ({ signal }) =>
      (await unwrap(api.get<ApiSuccess<{ count: number }>>("/approvals/pending-count", { signal }))).count,
    refetchInterval: 60_000,
  });

function useDecision<T>(mutationFn: (input: T) => Promise<ApprovalRequest>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    // Approving changes stock, pieces and pay: any list may have moved.
    onSettled: () => void queryClient.invalidateQueries(),
  });
}

const decide = async (id: string, action: "approve" | "reject" | "cancel", body: object) =>
  (await unwrap(api.post<ApiSuccess<{ request: ApprovalRequest }>>(`/approvals/${id}/${action}`, body))).request;

export const useApprove = () =>
  useDecision(({ id, comment }: { id: string; comment: string | null }) => decide(id, "approve", { comment }));

export const useReject = () =>
  useDecision(({ id, comment }: { id: string; comment: string }) => decide(id, "reject", { comment }));

export const useCancelRequest = () => useDecision(({ id }: { id: string }) => decide(id, "cancel", {}));
