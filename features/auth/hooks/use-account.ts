"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { authApi } from "../api/auth.api";
import { authKeys } from "../api/auth.keys";
import { signOut } from "../lib/sign-out";
import type { CurrentUser } from "../types/auth.types";

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authApi.updateProfile,
    onSuccess: (user) => {
      const before = queryClient.getQueryData<CurrentUser>(authKeys.me())?.calendar;

      // Month totals, trends and exports are worked out in the user's calendar on the server:
      // after a change, nothing cached in the old calendar may be shown again.
      if (before && before !== user.calendar) {
        queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== authKeys.me()[0] });
      }

      queryClient.setQueryData(authKeys.me(), user);
    },
  });
}

export function useSessions() {
  return useQuery({ queryKey: authKeys.sessions(), queryFn: authApi.listSessions });
}

export function useRevokeSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: authApi.revokeSession,
    onSuccess: ({ current }) => {
      if (current) {
        void signOut("signed-out");
        return;
      }
      void queryClient.invalidateQueries({ queryKey: authKeys.sessions() });
    },
  });
}
