/* hooks/eval.ts — user eval cases, runs, compare and the workspace dashboard. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import {
  EvalCaseConflictDetails,
  type EvalCase,
  type EvalCaseInputBody,
  type EvalCaseList,
  type EvalCompare,
  type EvalDashboard,
  type EvalRunDetail,
  type EvalRunList,
} from "@devdigest/shared";
import { evalKeys } from "./keys";

export function useEvalDashboard() {
  return useQuery({
    queryKey: evalKeys.dashboard(),
    queryFn: () => api.get<EvalDashboard>("/eval/dashboard"),
    retry: false,
  });
}

export function useEvalCases(agentId: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.cases(agentId),
    queryFn: () => api.get<EvalCaseList>(`/agents/${agentId}/eval-cases`),
    enabled: !!agentId,
    retry: false,
  });
}

/** Run history; polls every 2s while any run is still running. */
export function useEvalRuns(agentId: string | null | undefined, days: number) {
  return useQuery({
    queryKey: evalKeys.runs(agentId, days),
    queryFn: () => api.get<EvalRunList>(`/agents/${agentId}/eval-runs?days=${days}`),
    enabled: !!agentId,
    retry: false,
    refetchInterval: (q) =>
      q.state.data?.runs.some((r) => r.status === "running") ? 2000 : false,
  });
}

export function useEvalRun(id: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.run(id),
    queryFn: () => api.get<EvalRunDetail>(`/eval-runs/${id}`),
    enabled: !!id,
    retry: false,
  });
}

export function useEvalCompare(a: string | null | undefined, b: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.compare(a, b),
    queryFn: () => api.get<EvalCompare>(`/eval-runs/compare?a=${a}&b=${b}`),
    enabled: !!a && !!b,
    retry: false,
  });
}

export function useCreateEvalCaseFromFinding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (findingId: string) => api.post<EvalCase>(`/findings/${findingId}/eval-case`),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

export function useCreateEvalCase(agentId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: EvalCaseInputBody) =>
      api.post<EvalCase>(`/agents/${agentId}/eval-cases`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

export function useUpdateEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: EvalCaseInputBody }) =>
      api.put<EvalCase>(`/eval-cases/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

export function useConfirmEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<EvalCase>(`/eval-cases/${id}/confirm`),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

export function useDeleteEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: true }>(`/eval-cases/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

/** Start a run (all confirmed cases, or a `case_ids` subset). Responds 202 `{ id }`. */
export function useStartEvalRun(agentId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { case_ids?: string[] } = {}) =>
      api.post<{ id: string }>(`/agents/${agentId}/eval-runs`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: evalKeys.runsAll(agentId) });
      qc.invalidateQueries({ queryKey: evalKeys.cases(agentId) });
      qc.invalidateQueries({ queryKey: evalKeys.dashboard() });
    },
  });
}

/** Parse the `{ case_id, agent_id }` details of a 409 `eval_case_exists` error. */
export function conflictDetails(e: unknown): EvalCaseConflictDetails | null {
  if (!(e instanceof ApiError)) return null;
  const parsed = EvalCaseConflictDetails.safeParse(e.details);
  return parsed.success ? parsed.data : null;
}
