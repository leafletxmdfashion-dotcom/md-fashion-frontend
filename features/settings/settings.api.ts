"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, unwrap, type ApiSuccess } from "@/lib/api-client";

// Mirrors md_backend/src/modules/settings.

export interface Settings {
  companyName: string;
  address: string | null;
  phone: string | null;
  /** Given to new fabrics when no reorder level is typed. */
  defaultReorderLevel: number | null;
  /** Suggests the next lot number: {seq} and optionally {year}. */
  lotNumberPattern: string;
  approveAdjustments: boolean;
  approveReversals: boolean;
  updatedBy: string | null;
  updatedAt: string;
}

export type SettingsInput = Omit<Settings, "updatedBy" | "updatedAt">;

export const settingsKeys = {
  all: ["settings"] as const,
  nextLot: (pattern?: string) => ["settings", "next-lot", pattern ?? ""] as const,
};

export const useSettings = () =>
  useQuery({
    queryKey: settingsKeys.all,
    queryFn: async ({ signal }) =>
      (await unwrap(api.get<ApiSuccess<{ settings: Settings }>>("/settings", { signal }))).settings,
    staleTime: 5 * 60_000,
  });

/** The lot number the pattern suggests next (the saved pattern when none is given). */
export const useNextLotNumber = (pattern?: string, enabled = true) =>
  useQuery({
    queryKey: settingsKeys.nextLot(pattern),
    queryFn: async ({ signal }) =>
      (
        await unwrap(
          api.get<ApiSuccess<{ lotNumber: string }>>("/settings/next-lot-number", {
            params: pattern ? { pattern } : {},
            signal,
          }),
        )
      ).lotNumber,
    enabled,
  });

export function useSaveSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: SettingsInput) =>
      (await unwrap(api.put<ApiSuccess<{ settings: Settings }>>("/settings", input))).settings,
    onSuccess: (settings) => {
      queryClient.setQueryData(settingsKeys.all, settings);
      void queryClient.invalidateQueries({ queryKey: ["settings", "next-lot"] });
    },
  });
}
