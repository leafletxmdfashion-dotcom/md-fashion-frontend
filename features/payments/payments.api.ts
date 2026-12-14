"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { params, POSTING, useFlowMutation, type ListFilters } from "@/features/packing/packing.api";
import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

// Mirrors md_backend/src/modules/payments. Amounts are signed decimal text:
// + the business owes the person, − the person owes the business.

export type EntryKind = "EARNING" | "PAYMENT" | "ADVANCE" | "EXPENSE" | "CREDIT" | "RECOVERY" | "OTHER";

/** The five built-in kinds of manual entry. */
export type ManualType = Exclude<EntryKind, "EARNING" | "OTHER">;

/** A kind of entry the business added itself ("Bonus", "Fine"...). */
export interface MoneyKind {
  id: string;
  name: string;
  /** +1 adds to the balance (we owe them more), -1 takes from it. */
  sign: 1 | -1;
  /** Cash or bank changes hands, so "Paid by" is asked. */
  movesMoney: boolean;
  active: boolean;
}

export interface Totals {
  earned: string;
  paid: string;
  advances: string;
  expenses: string;
  credits: string;
  recovered: string;
  balance: string;
  lastDate: string | null;
}

export interface PersonRow extends Totals {
  id: string;
  number: number;
  name: string;
  phone: string | null;
  category: string;
  active: boolean;
}

export interface PeoplePage {
  people: PersonRow[];
  total: number;
  summary: {
    people: number;
    payable: string;
    receivable: string;
    earnedThisMonth: string;
    paidThisMonth: string;
    expensesThisMonth: string;
    advancesThisMonth: string;
  };
}

export interface PersonAccount {
  person: { id: string; number: number; name: string; phone: string | null; category: string; active: boolean } | null;
  summary: Totals | null;
  /** Asked with a period (a season): what it opened with, what happened in it, and the balance at its end. */
  period?: (Totals & { from: string; to: string; opening: string; change: string }) | null;
}

export interface LedgerEntry {
  id: string;
  date: string;
  type: string;
  kind: EntryKind;
  label: string;
  /** Name of the business's own kind, for OTHER entries. */
  kindName: string | null;
  kindId: string | null;
  amount: string;
  balance: string;
  description: string;
  method: "CASH" | "BANK" | "WALLET" | null;
  category: string | null;
  reference: string | null;
  sourceType: string;
  reversible: boolean;
  reversed: boolean;
  karigar: { id: string; number: number; name: string };
  createdBy: string;
  createdAt: string;
}

export interface LedgerPage {
  entries: LedgerEntry[];
  total: number;
  summary: { credit: string; debit: string; net: string };
}

export interface EntryInput {
  karigarId: string;
  /** A built-in kind, or kindId for one of the business's own kinds. */
  type?: ManualType;
  kindId?: string;
  amount: number;
  entryDate: string;
  method: "CASH" | "BANK" | "WALLET" | null;
  category: string | null;
  reference: string | null;
  note: string | null;
}

/** What each manual entry means and which way it moves the balance. */
export const ENTRY_TYPES: Record<ManualType, { label: string; hint: string; sign: 1 | -1; categories: string[] }> = {
  PAYMENT: {
    label: "Payment",
    hint: "Wages or salary paid to them",
    sign: -1,
    categories: ["Wages", "Salary", "Weekly payment", "Settlement"],
  },
  ADVANCE: {
    label: "Advance / loan",
    hint: "Money lent, to be cut from pay or returned",
    sign: -1,
    categories: ["Festival", "Wedding", "Medical", "Family need", "Loan"],
  },
  EXPENSE: {
    label: "Expense",
    hint: "Spent on them: food, tea, travel, occasion",
    sign: -1,
    categories: ["Food", "Tea & snacks", "Travel", "Medical", "Occasion", "Room rent"],
  },
  CREDIT: {
    label: "Credit",
    hint: "Owed to them: salary, bonus, overtime",
    sign: 1,
    categories: ["Salary", "Bonus", "Overtime", "Allowance", "Festival bonus"],
  },
  RECOVERY: {
    label: "Money received back",
    hint: "They returned an advance or paid back",
    sign: 1,
    categories: ["Advance returned", "Loan returned", "Deduction"],
  },
};

export const KIND_LABEL: Record<EntryKind, string> = {
  EARNING: "Earning",
  PAYMENT: "Payment",
  ADVANCE: "Advance / loan",
  EXPENSE: "Expense",
  CREDIT: "Credit",
  RECOVERY: "Received back",
  OTHER: "Other kinds",
};

export const METHOD_LABEL = { CASH: "Cash", BANK: "Bank", WALLET: "eSewa / wallet" } as const;

function listQuery<T>(key: readonly unknown[], url: string, filters: ListFilters, enabled = true) {
  return {
    queryKey: key,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      unwrap(api.get<ApiSuccess<T>>(url, { params: params(filters), signal })),
    placeholderData: keepPreviousData,
    enabled,
  };
}

export const usePeople = (filters: ListFilters, enabled = true) =>
  useQuery(listQuery<PeoplePage>(["payments", "people", filters], "/payments/people", filters, enabled));

/** `range`: a season's dates, for that season's figures and the balance it opened with. */
export const usePersonAccount = (id: string | undefined, range?: { from: string; to: string; seasonId?: string } | null) =>
  useQuery({
    queryKey: ["payments", "person", id ?? "", range?.from ?? "", range?.to ?? "", range?.seasonId ?? ""],
    queryFn: ({ signal }) =>
      unwrap(
        api.get<ApiSuccess<PersonAccount>>(`/payments/people/${id}`, {
          signal,
          ...(range ? { params: range } : {}),
        }),
      ),
    enabled: Boolean(id),
  });

export const useLedger = (filters: ListFilters) =>
  useQuery(listQuery<LedgerPage>(["payments", "ledger", filters], "/payments/ledger", filters));

export const useMyAccount = () =>
  useQuery({
    queryKey: ["payments", "me"],
    queryFn: ({ signal }) => unwrap(api.get<ApiSuccess<PersonAccount>>("/payments/me", { signal })),
  });

export const useMyLedger = (filters: ListFilters, enabled = true) =>
  useQuery(listQuery<LedgerPage>(["payments", "me", "ledger", filters], "/payments/me/ledger", filters, enabled));

export const useRecordEntry = () =>
  useFlowMutation(
    async (input: EntryInput) =>
      (await unwrap(api.post<ApiSuccess<{ entry: { id: string } }>>("/payments/entries", input, POSTING))).entry,
  );

export const useMoneyKinds = () =>
  useQuery({
    queryKey: ["payments", "kinds"],
    queryFn: async ({ signal }) =>
      (await unwrap(api.get<ApiSuccess<{ kinds: MoneyKind[] }>>("/payments/kinds", { signal }))).kinds,
    staleTime: 5 * 60_000,
  });

/** Every kind, hidden ones too (Settings). */
export const useAllMoneyKinds = (enabled: boolean) =>
  useQuery({
    queryKey: ["payments", "kinds", "all"],
    queryFn: async ({ signal }) =>
      (await unwrap(api.get<ApiSuccess<{ kinds: MoneyKind[] }>>("/payments/kinds", { params: { all: "1" }, signal })))
        .kinds,
    enabled,
  });

export const useUpdateMoneyKind = () =>
  useFlowMutation(
    async ({ id, ...input }: { id: string; name?: string; active?: boolean }) =>
      (await unwrap(api.patch<ApiSuccess<{ kind: MoneyKind }>>(`/payments/kinds/${id}`, input))).kind,
  );

export const useCreateMoneyKind = () =>
  useFlowMutation(
    async (input: { name: string; sign: 1 | -1; movesMoney: boolean }) =>
      (await unwrap(api.post<ApiSuccess<{ kind: MoneyKind }>>("/payments/kinds", input))).kind,
  );

/** Replaces a payment, advance or other manual entry with the corrected one. */
export const useEditEntry = () =>
  useFlowMutation(
    async ({ id, ...input }: EntryInput & { id: string }) =>
      (await unwrap(api.patch<ApiSuccess<{ entry: { id: string } }>>(`/payments/entries/${id}`, input, POSTING)))
        .entry,
  );

/** Deletes a manual entry (an opposite entry on the same date; the pair is hidden from the ledger). */
export const useDeleteEntry = () =>
  useFlowMutation(async ({ id, reason }: { id: string; reason: string | null }) => {
    await api.delete(`/payments/entries/${id}`, { data: { reason }, ...POSTING });
  });
