"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

// Mirrors md_backend/src/modules/dashboard/dashboard.ts. Sections are null when the
// signed-in user may not see them.

export type Flow = "cut" | "good" | "packed" | "dispatched";

export interface Ranked {
  id: string;
  name: string;
  pieces: number;
}

export interface Dashboard {
  range: { from: string; to: string; days: number; bucket: "day" | "week"; previous: { from: string; to: string } };
  flow: {
    totals: Record<Flow, number>;
    previous: Record<Flow, number>;
    series: ({ date: string } & Record<Flow, number>)[];
  } | null;
  pipeline: { toIssue: number; withTeams: number; inRework: number; toPack: number; inGodown: number } | null;
  rejects: { rejected: number; sentToRework: number } | null;
  teams: { jogadi: Ranked[] | null; packing: Ranked[] | null } | null;
  items: { packed: Ranked[]; inStock: Ranked[] } | null;
  fabric: {
    lowStock: { id: string; name: string; unit: string; balance: number; threshold: number }[];
    purchases: number;
    purchasedAmount: string | null;
  } | null;
  costs: { kind: string; amount: string; previous: string }[] | null;
  payments: { payable: string; receivable: string; peopleToPay: number; paidInRange: string } | null;
  /** Work waiting for a price; each part null without its view right. */
  waiting: {
    stitchingRates: { issues: number; pieces: number } | null;
    packingRates: { entries: number; pieces: number } | null;
    fabricBills: { purchases: number; oldest: string | null } | null;
  } | null;
  recent:
    | {
        id: string;
        at: string;
        label: string;
        severity: "info" | "notice" | "warning" | "critical";
        outcome: "success" | "failure";
        actor: string | null;
        reason: string | null;
      }[]
    | null;
}

export const useDashboard = (range: { from: string; to: string; seasonId?: string }) =>
  useQuery({
    queryKey: ["dashboard", range],
    queryFn: async ({ signal }) => unwrap(api.get<ApiSuccess<Dashboard>>("/dashboard", { params: range, signal })),
    placeholderData: keepPreviousData,
    // A live picture of the floor: refresh in the background every minute.
    refetchInterval: 60_000,
  });
