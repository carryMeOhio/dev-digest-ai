/* hooks/brief.ts — the PR Brief card
   (GET /pulls/:id/brief, POST /pulls/:id/brief/generate). */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import type { PrBriefRecord } from "@devdigest/shared";
import { pullKeys } from "./keys";

/** The persisted brief, or `null` when none exists yet (404 → empty state). */
export function usePrBrief(prId: string | null | undefined) {
  return useQuery({
    queryKey: pullKeys.brief(prId),
    queryFn: async (): Promise<PrBriefRecord | null> => {
      try {
        return await api.get<PrBriefRecord>(`/pulls/${prId}/brief`);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    enabled: !!prId,
    retry: false,
  });
}

/** Generate (or regenerate) the brief. A failed result is left out of the cache. */
export function useGenerateBrief(prId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<PrBriefRecord>(`/pulls/${prId}/brief/generate`),
    onSuccess: (data) => {
      if (data.status === "ready") qc.setQueryData(pullKeys.brief(prId), data);
    },
  });
}
