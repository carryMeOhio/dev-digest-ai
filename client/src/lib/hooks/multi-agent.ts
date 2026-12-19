/* hooks/multi-agent.ts — React Query hooks for SPEC-04 multi-agent review.
   Start a multi-run, read one by id / latest for a PR, per-agent estimates. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import type { AgentEstimates, MultiAgentRun } from "@devdigest/shared";
import { multiAgentKeys, pullKeys } from "./keys";

/** Poll interval while a multi-run is still in flight. */
const RUNNING_POLL_MS = 3000;

/** Start a multi-agent run for a PR. 409 `multi_run_active` → see `multiRunActiveId`. */
export function useStartMultiAgentRun(prId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (agentIds: string[]) =>
      api.post<MultiAgentRun>(`/pulls/${prId}/multi-agent-run`, { agent_ids: agentIds }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: multiAgentKeys.latest(prId) });
      qc.invalidateQueries({ queryKey: pullKeys.reviews(prId) });
      qc.invalidateQueries({ queryKey: pullKeys.runs(prId) });
      qc.invalidateQueries({ queryKey: pullKeys.activeRuns(prId) });
    },
  });
}

/** One multi-run by id. No retry: a 404 must surface immediately (AC-89). */
export function useMultiAgentRun(id: string | null | undefined) {
  return useQuery({
    queryKey: multiAgentKeys.run(id),
    queryFn: () => api.get<MultiAgentRun>(`/multi-agent-runs/${id}`),
    enabled: !!id,
    retry: false,
    refetchInterval: (query) => (query.state.data?.status === "running" ? RUNNING_POLL_MS : false),
  });
}

/** The most recent multi-run for a PR, or null when none exists. */
export function useLatestMultiAgentRun(prId: string | null | undefined) {
  return useQuery({
    queryKey: multiAgentKeys.latest(prId),
    queryFn: () => api.get<MultiAgentRun | null>(`/pulls/${prId}/multi-agent`),
    enabled: !!prId,
  });
}

/** Per-agent time/cost estimates for a PR; only fetched once a PR is picked. */
export function useAgentEstimates(prId: string | null | undefined) {
  return useQuery({
    queryKey: multiAgentKeys.estimates(prId),
    queryFn: () => api.get<AgentEstimates>(`/pulls/${prId}/agent-estimates`),
    enabled: !!prId,
  });
}

/** Returns a function that refreshes one multi-run's cached data. */
export function useInvalidateMultiAgentRun(id: string | null | undefined) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: multiAgentKeys.run(id) });
}

/** The active multi-run id carried by a 409 `multi_run_active` error, else null. */
export function multiRunActiveId(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.status !== 409 || err.code !== "multi_run_active") {
    return null;
  }
  const d = err.details as { multi_agent_run_id?: unknown } | undefined;
  return typeof d?.multi_agent_run_id === "string" ? d.multi_agent_run_id : null;
}
