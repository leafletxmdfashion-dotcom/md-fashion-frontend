import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

// Delete previews and Undo everything (md_backend src/modules/corrections).

export interface RecordRef {
  kind: string;
  id: string;
  /** What people call it: "P-12", "CUT-4". */
  number: string;
  label: string;
  href: string;
  postedAt: string;
}

export interface Impact {
  record: RecordRef;
  /** Nothing depends on it and nothing locks it. */
  deletable: boolean;
  /** What deleting just this record changes, in plain sentences. */
  effects: string[];
  /** Entries built directly on it. */
  blockers: RecordRef[];
  /** Entries that can never be undone here (ended season, completed lot), with why. */
  hardBlockers: (RecordRef & { reason: string })[];
  /** Everything Undo everything would delete before the record, in that order. */
  chain: RecordRef[];
  chainEffects: string[];
  chainToken: string;
  canUndoChain: boolean;
  /**
   * Set when the record belongs to an ended season: it is corrected by a posting dated today in
   * the open season (null: none is open), never by rewriting the closed one.
   */
  seasonCorrection: { season: string; openSeason: string | null; allowed: boolean } | null;
}

export const correctionKeys = {
  impact: (kind: string, id: string) => ["corrections", kind, id] as const,
};

export const correctionsApi = {
  impact(kind: string, id: string, signal?: AbortSignal): Promise<Impact> {
    return unwrap(
      api.get<ApiSuccess<Impact>>(`/corrections/${kind}/${id}/impact`, {
        signal,
      }),
    );
  },

  async undoChain(kind: string, id: string, input: { token: string; reason: string | null }): Promise<number> {
    const result = await unwrap(
      api.post<ApiSuccess<{ count: number }>>(`/corrections/${kind}/${id}/undo-chain`, input),
    );

    return result.count;
  },
};
