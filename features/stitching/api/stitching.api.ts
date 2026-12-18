import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

import type {
  AvailableLot,
  IssueDetail,
  IssueInput,
  IssuePage,
  JogadiTeam,
  ListFilters,
  LotBalance,
  ReceiptInput,
  RejectPage,
  ReworkPage,
  TeamInput,
  TeamKind,
} from "../types/stitching.types";

export const stitchingKeys = {
  all: ["stitching"] as const,
  teamLists: () => [...stitchingKeys.all, "teams"] as const,
  teams: (activeOnly: boolean, kind?: TeamKind) => [...stitchingKeys.teamLists(), activeOnly, kind ?? "ALL"] as const,
  lots: (search: string) => [...stitchingKeys.all, "lots", search] as const,
  balance: (lotId: string) => [...stitchingKeys.all, "balance", lotId] as const,
  issues: (filters: ListFilters) => [...stitchingKeys.all, "issues", filters] as const,
  issue: (id: string) => [...stitchingKeys.all, "issue", id] as const,
  rework: (filters: ListFilters) => [...stitchingKeys.all, "rework", filters] as const,
  rejects: (filters: ListFilters) => [...stitchingKeys.all, "rejects", filters] as const,
  rejectReasons: () => [...stitchingKeys.all, "reject-reasons"] as const,
};

/** Drops empty filters so they never reach the query string. */
function params(filters: ListFilters) {
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined && value !== ""));
}

// Postings touch stock, earnings and cost in one transaction; allow for a far-away database.
const POSTING = { timeout: 60_000 };

/** One key per submission: sent again after a lost reply, the server answers with the first result. */
const once = (idempotencyKey: string) => ({ ...POSTING, headers: { "Idempotency-Key": idempotencyKey } });

export const stitchingApi = {
  async teams(activeOnly: boolean, kind: TeamKind | undefined, signal?: AbortSignal): Promise<JogadiTeam[]> {
    const query = params({ active: activeOnly ? "true" : undefined, kind });

    return (await unwrap(api.get<ApiSuccess<{ teams: JogadiTeam[] }>>("/teams", { params: query, signal }))).teams;
  },

  async createTeam(input: TeamInput): Promise<JogadiTeam> {
    return (await unwrap(api.post<ApiSuccess<{ team: JogadiTeam }>>("/teams", input))).team;
  },

  async updateTeam({ id, ...input }: TeamInput & { id: string }): Promise<JogadiTeam> {
    return (await unwrap(api.put<ApiSuccess<{ team: JogadiTeam }>>(`/teams/${id}`, input))).team;
  },

  async lots(search: string, signal?: AbortSignal): Promise<AvailableLot[]> {
    return (
      await unwrap(
        api.get<ApiSuccess<{ lots: AvailableLot[] }>>("/stitching/lots", { params: params({ search }), signal }),
      )
    ).lots;
  },

  balance(lotId: string, signal?: AbortSignal): Promise<LotBalance> {
    return unwrap(api.get<ApiSuccess<LotBalance>>(`/stitching/lots/${lotId}/balance`, { signal }));
  },

  issues(filters: ListFilters, signal?: AbortSignal): Promise<IssuePage> {
    return unwrap(api.get<ApiSuccess<IssuePage>>("/stitching/issues", { params: params(filters), signal }));
  },

  async issue(id: string, signal?: AbortSignal, seasonId?: string): Promise<IssueDetail> {
    return (await unwrap(api.get<ApiSuccess<{ issue: IssueDetail }>>(`/stitching/issues/${id}`, { signal, params: seasonId ? { seasonId } : undefined }))).issue;
  },

  /** One issue per team, posted together. */
  async createIssue({ idempotencyKey, ...input }: IssueInput & { idempotencyKey: string }): Promise<IssueDetail[]> {
    return (
      await unwrap(api.post<ApiSuccess<{ issues: IssueDetail[] }>>("/stitching/issues", input, once(idempotencyKey)))
    ).issues;
  },

  async reverseIssue({ id, reason }: { id: string; reason: string }): Promise<IssueDetail> {
    return (
      await unwrap(api.post<ApiSuccess<{ issue: IssueDetail }>>(`/stitching/issues/${id}/reverse`, { reason }, POSTING))
    ).issue;
  },

  async setRate({ id, rate, reason }: { id: string; rate: number; reason: string | null }): Promise<IssueDetail> {
    return (
      await unwrap(
        api.post<ApiSuccess<{ issue: IssueDetail }>>(`/stitching/issues/${id}/rate`, { rate, reason }, POSTING),
      )
    ).issue;
  },

  async receive({
    issueId,
    idempotencyKey,
    ...input
  }: ReceiptInput & { issueId: string; idempotencyKey: string }): Promise<IssueDetail> {
    return (
      await unwrap(
        api.post<ApiSuccess<{ issue: IssueDetail }>>(
          `/stitching/issues/${issueId}/receipts`,
          input,
          once(idempotencyKey),
        ),
      )
    ).issue;
  },

  /** Delete (reason optional). Refused with the entries built on it; the delete dialog previews those first. */
  async deleteIssue({ id, reason, currentSeason }: { id: string; reason: string | null; currentSeason?: boolean }): Promise<void> {
    await api.delete(`/stitching/issues/${id}`, { ...POSTING, data: { reason, currentSeason } });
  },

  async deleteReceipt({ id, reason, currentSeason }: { id: string; reason: string | null; currentSeason?: boolean }): Promise<void> {
    await api.delete(`/stitching/receipts/${id}`, { ...POSTING, data: { reason, currentSeason } });
  },

  /** Corrects the work, notes and unreceived pieces of an issue, in place. */
  async editIssue({
    id,
    ...input
  }: {
    id: string;
    operation: string;
    notes: string | null;
    /** Left out, these three stay as they are. A new rate re-prices pay already posted. */
    issueDate?: string;
    rate?: number;
    rateReason?: string | null;
    /** Only while nothing has come back. */
    assignee?: { teamId: string } | { karigarId: string } | { karigarIds: string[] };
    lines: { id: string; quantity: number }[];
  }): Promise<IssueDetail> {
    return (await unwrap(api.patch<ApiSuccess<{ issue: IssueDetail }>>(`/stitching/issues/${id}`, input, POSTING))).issue;
  },

  /** Replaces a receipt: the old version's pieces and pay are taken back and the corrected one posted, same number. */
  async editReceipt({ id, ...input }: ReceiptInput & { id: string }): Promise<IssueDetail> {
    return (await unwrap(api.patch<ApiSuccess<{ issue: IssueDetail }>>(`/stitching/receipts/${id}`, input, POSTING)))
      .issue;
  },

  async reverseReceipt({ id, reason }: { id: string; reason: string }): Promise<IssueDetail> {
    return (
      await unwrap(
        api.post<ApiSuccess<{ issue: IssueDetail }>>(`/stitching/receipts/${id}/reverse`, { reason }, POSTING),
      )
    ).issue;
  },

  rework(filters: ListFilters, signal?: AbortSignal): Promise<ReworkPage> {
    return unwrap(api.get<ApiSuccess<ReworkPage>>("/stitching/rework", { params: params(filters), signal }));
  },

  async updateRework({
    id,
    ...input
  }: {
    id: string;
    status: "ASSIGNED" | "IN_PROGRESS";
    assignedToId: string | null;
  }) {
    await api.put(`/stitching/rework/${id}`, input);
  },

  async resolveRework({
    id,
    ...input
  }: {
    id: string;
    resolvedOn: string;
    recovered: number;
    failed: number;
    failedReason: string | null;
  }) {
    await api.post(`/stitching/rework/${id}/resolve`, input, POSTING);
  },

  rejects(filters: ListFilters, signal?: AbortSignal): Promise<RejectPage> {
    return unwrap(api.get<ApiSuccess<RejectPage>>("/stitching/rejects", { params: params(filters), signal }));
  },

  async rejectReasons(signal?: AbortSignal): Promise<string[]> {
    return (await unwrap(api.get<ApiSuccess<{ reasons: string[] }>>("/stitching/reject-reasons", { signal }))).reasons;
  },
};
