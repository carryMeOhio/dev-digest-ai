/* hooks/ci.ts — Export to CI: agent CI tab, global CI runs, preview and install. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type {
  CiExport,
  CiExportInputBody,
  CiFile,
  CiRefreshResult,
  CiRun,
  CiTabData,
} from "@devdigest/shared";
import { ciKeys } from "./keys";

export function useCiTab(agentId: string | null | undefined) {
  return useQuery({
    queryKey: ciKeys.tab(agentId),
    queryFn: () => api.get<CiTabData>(`/agents/${agentId}/ci`),
    enabled: !!agentId,
    retry: false,
  });
}

export function useCiRuns() {
  return useQuery({
    queryKey: ciKeys.runs(),
    queryFn: () => api.get<CiRun[]>("/ci/runs"),
    retry: false,
  });
}

export function useRefreshCiRuns() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<CiRefreshResult>("/ci/runs/refresh"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ciKeys.all }),
  });
}

export function usePreviewCi(agentId: string | null | undefined) {
  return useMutation({
    mutationFn: (body: CiExportInputBody) =>
      api.post<CiFile[]>(`/agents/${agentId}/export-ci/preview`, body),
  });
}

export function useInstallCi(agentId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CiExportInputBody) =>
      api.post<CiExport>(`/agents/${agentId}/export-ci`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ciKeys.tab(agentId) }),
  });
}
