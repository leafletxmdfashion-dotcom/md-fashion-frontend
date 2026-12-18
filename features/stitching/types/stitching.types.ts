import type { KarigarCategory } from "@/features/production/types/production.types";

export type ListFilters = Record<string, string | number | undefined>;

export type SplitMethod = "EQUAL" | "PERCENT" | "AMOUNT";

export type ReworkStatus = "PENDING" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | "CANCELLED";

export type TeamKind = "JOGADI" | "PACKING";

export interface TeamMember {
  karigarId: string;
  /** K-001 */
  code: string;
  name: string;
  category: KarigarCategory;
  active: boolean;
  joinedAt: string;
}

/** A team of karigars: Jogadi (stitching) or Packing. Earnings split equally over the members. */
export interface JogadiTeam {
  id: string;
  code: string;
  kind: TeamKind;
  name: string;
  active: boolean;
  notes: string | null;
  createdAt: string;
  members: TeamMember[];
  /** Jogadi: pieces issued to the team and not yet received back. */
  piecesHeld: number;
  /** Packing: pieces the team packed this month. */
  packedThisMonth: number;
}

export type Team = JogadiTeam;

export interface TeamInput {
  /** Chosen once, when the team is made. */
  kind?: TeamKind;
  name: string;
  active: boolean;
  notes: string | null;
  members: { karigarId: string }[];
}

export interface AvailableLot {
  id: string;
  lotNumber: string;
  articleName: string;
  available: number;
}

/** One size of a lot, every colour together (stitching works in bulk). */
export interface BalanceRow {
  size: string;
  cut: number;
  unissued: number;
  issued: number;
  received: number;
  wip: number;
  good: number;
  rework: number;
  reject: number;
}

export interface LotBalance {
  lot: { id: string; lotNumber: string; articleName: string; status: string };
  rows: BalanceRow[];
  totals: Omit<BalanceRow, "size">;
}

export interface IssueListItem {
  id: string;
  number: number;
  date: string;
  status: "POSTED" | "REVERSED";
  operation: string;
  /** Null without permission to see money. */
  rate: string | null;
  /** True while the rate per piece is still to be set: nothing is paid yet. */
  ratePending: boolean;
  /** Team id is null when the work went to one karigar (karigarId); name is the team's or the karigar's. */
  team: { id: string | null; name: string };
  karigarId: string | null;
  lot: { id: string; lotNumber: string; articleName: string };
  issued: number;
  received: number;
  wip: number;
}

export interface IssuePage {
  issues: IssueListItem[];
  total: number;
  /**
   * Of the live issues in the list shown: pieces handed out, pieces back, what the teams still hold
   * and in how many issues. ratePending: posted issues with no rate yet (whatever the filters).
   */
  summary: { issued: number; received: number; wip: number; open: number; ratePending: number };
}

export interface Reversal {
  at: string;
  by: string | null;
  reason: string | null;
}

export interface IssueLine {
  id: string;
  colour: string;
  sizeLabel: string;
  quantity: number;
  received: number;
  outstanding: number;
}

export interface Receipt {
  id: string;
  number: number;
  status: "POSTED" | "REVERSED";
  date: string;
  splitMethod: SplitMethod;
  good: number;
  earning: string | null;
  notes: string | null;
  lines: {
    colour: string;
    sizeLabel: string;
    received: number;
    good: number;
    rework: number;
    reject: number;
    rejectReason: string | null;
  }[];
  allocations: { karigarId: string; amount: string }[] | null;
  /** Who this receipt pays: the issue's roster (on or off) and anyone added for it. */
  participants: ReceiptParticipant[];
  createdBy: string;
  createdAt: string;
  reversal: Reversal | null;
}

export interface IssueDetail {
  id: string;
  number: number;
  status: "POSTED" | "REVERSED";
  date: string;
  operation: string;
  rate: string | null;
  ratePending: boolean;
  /** Every rate set or change, oldest first; null without permission to see money. */
  rateChanges: RateChange[] | null;
  splitMethod: "EQUAL" | "PERCENT";
  notes: string | null;
  lot: { id: string; lotNumber: string; articleName: string; status: string };
  /** Set when the lot was made from wastage: the issue is then edited and removed as that entry. */
  wastage: { id: string; code: string } | null;
  team: { id: string | null; name: string };
  karigarId: string | null;
  /** TEAM: a saved team. SOLO: one karigar. AD_HOC: workers chosen for this work only. */
  assigneeKind: "TEAM" | "SOLO" | "AD_HOC";
  members: { karigarId: string; name: string; sharePercent: number | null }[];
  lines: IssueLine[];
  receipts: Receipt[];
  createdBy: string;
  createdAt: string;
  reversal: Reversal | null;
}

/** One lot's pieces for one kind of work at one rate, to one team or divided between several. */
export interface IssueInput {
  lotId: string;
  operation: string;
  /** Null = rate pending: set it later from the issue. */
  rate: number | null;
  issueDate: string;
  notes: string | null;
  /** Each part goes to a Jogadi team (teamId) or one karigar (karigarId). */
  teams: {
    teamId?: string;
    karigarId?: string;
    /** Workers chosen for this work only: no team is saved. */
    karigarIds?: string[];
    lines: { colour?: string; sizeLabel: string; quantity: number }[];
  }[];
}

/** A rate set (oldRate null: pay released) or changed after work was paid (difference posted). */
export interface RateChange {
  id: string;
  oldRate: string | null;
  newRate: string;
  pieces: number;
  amount: string;
  reason: string | null;
  by: string;
  at: string;
}

export interface ReceiptInput {
  receiptDate: string;
  notes: string | null;
  lines: { issueLineId: string; good: number; rework: number; reject: number; rejectReason: string | null }[];
  splitMethod: SplitMethod;
  /** Every roster member, on or off, plus anyone added for this receipt. */
  participants: { karigarId: string; included: boolean; percent?: number | null; amount?: number | null }[];
}

export interface ReceiptParticipant {
  karigarId: string;
  name: string;
  source: "ISSUE" | "ADDED";
  included: boolean;
  percent: number | null;
  amount: string | null;
}

export interface ReworkItem {
  id: string;
  number: number;
  status: ReworkStatus;
  colour: string;
  sizeLabel: string;
  quantity: number;
  recovered: number;
  failed: number;
  pending: number;
  createdAt: string;
  lot: { id: string; lotNumber: string; articleName: string };
  issue: { id: string; number: number; teamName: string };
  receiptNumber: number;
  assignedTo: { id: string; name: string } | null;
}

export interface ReworkPage {
  items: ReworkItem[];
  total: number;
  pending: number;
}

export interface RejectRow {
  id: string;
  date: string;
  source: "RECEIPT" | "REWORK";
  reference: string;
  lot: { id: string; lotNumber: string; articleName: string };
  teamName: string;
  colour: string;
  sizeLabel: string;
  quantity: number;
  reason: string;
}

export interface RejectPage {
  rejects: RejectRow[];
  total: number;
  pieces: number;
}
