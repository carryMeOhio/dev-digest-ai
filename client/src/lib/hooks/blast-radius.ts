/* hooks/blast-radius.ts — the PR Overview "Blast radius" card
   (GET /pulls/:id/blast-radius). */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { BlastRadiusResponse } from "@devdigest/shared";
import { pullKeys } from "./keys";

/** Changed symbols, their direct callers and the endpoints/crons they reach.
    A 404 (unknown PR) is an error — the card shows its retry state, never an empty one. */
export function useBlastRadius(prId: string | null | undefined) {
  return useQuery({
    queryKey: pullKeys.blastRadius(prId),
    queryFn: () => api.get<BlastRadiusResponse>(`/pulls/${prId}/blast-radius`),
    enabled: !!prId,
    retry: false,
  });
}
