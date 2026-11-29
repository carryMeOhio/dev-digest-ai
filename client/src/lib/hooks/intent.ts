/* hooks/intent.ts — the PR Intent card
   (GET /pulls/:id/intent, POST /pulls/:id/intent/refresh). */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import type { PrIntentRecord } from "@devdigest/shared";
import { pullKeys } from "./keys";

/** The persisted intent, or `null` when none exists yet (404 → empty state). */
export function usePrIntent(prId: string | null | undefined) {
  return useQuery({
    queryKey: pullKeys.intent(prId),
    queryFn: async (): Promise<PrIntentRecord | null> => {
      try {
        return await api.get<PrIntentRecord>(`/pulls/${prId}/intent`);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    enabled: !!prId,
    retry: false,
  });
}

/** Force a recompute. The server returns the full record — set it as the query data. */
export function useRefreshIntent(prId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<PrIntentRecord>(`/pulls/${prId}/intent/refresh`),
    onSuccess: (data) => {
      qc.setQueryData(pullKeys.intent(prId), data);
    },
  });
}
