/* hooks/context.ts — React Query hooks for Project Context: the repo's
   attachable Markdown docs and the per-agent / per-skill attachments. */
"use client";

import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { ContextAttachments, ContextDocContent, ContextDocList } from "@devdigest/shared";
import { contextKeys } from "./keys";

export type ContextOwnerKind = "agent" | "skill";

export interface SetContextInput {
  ownerId: string;
  repoId: string;
  paths: string[];
}

export function useContextDocs(repoId: string | null | undefined) {
  return useQuery({
    queryKey: contextKeys.docs(repoId),
    queryFn: () => api.get<ContextDocList>(`/repos/${repoId}/context/docs`),
    enabled: !!repoId,
    // A failed scan shows an inline error with an explicit Retry (AC-10).
    retry: false,
  });
}

export function useContextDocContent(
  repoId: string | null | undefined,
  path: string | null | undefined,
) {
  return useQuery({
    queryKey: contextKeys.content(repoId, path),
    queryFn: () =>
      api.get<ContextDocContent>(
        `/repos/${repoId}/context/docs/content?path=${encodeURIComponent(path ?? "")}`,
      ),
    enabled: !!repoId && !!path,
    retry: false,
  });
}

export function useAgentContext(agentId: string | null | undefined, repoId: string | null | undefined) {
  return useQuery({
    queryKey: contextKeys.agent(agentId, repoId),
    queryFn: () => api.get<ContextAttachments>(`/agents/${agentId}/context/${repoId}`),
    enabled: !!agentId && !!repoId,
  });
}

export function useSkillContext(skillId: string | null | undefined, repoId: string | null | undefined) {
  return useQuery({
    queryKey: contextKeys.skill(skillId, repoId),
    queryFn: () => api.get<ContextAttachments>(`/skills/${skillId}/context/${repoId}`),
    enabled: !!skillId && !!repoId,
  });
}

/** Re-scan the repo. The server returns the fresh list, so set it directly. */
export function useRescanContext(repoId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<ContextDocList>(`/repos/${repoId}/context/rescan`),
    onSuccess: (data) => {
      qc.setQueryData(contextKeys.docs(repoId), data);
      qc.invalidateQueries({ queryKey: contextKeys.contentAll(repoId) });
    },
  });
}

function ownerPath(kind: ContextOwnerKind, ownerId: string, repoId: string) {
  return `/${kind}s/${ownerId}/context/${repoId}`;
}

function ownerKey(kind: ContextOwnerKind, ownerId: string, repoId: string) {
  return kind === "agent" ? contextKeys.agent(ownerId, repoId) : contextKeys.skill(ownerId, repoId);
}

function putAttachments(kind: ContextOwnerKind, { ownerId, repoId, paths }: SetContextInput) {
  return api.put<ContextAttachments>(ownerPath(kind, ownerId, repoId), { paths });
}

function applySaved(
  qc: QueryClient,
  kind: ContextOwnerKind,
  { ownerId, repoId }: SetContextInput,
  data: ContextAttachments,
) {
  qc.setQueryData(ownerKey(kind, ownerId, repoId), data);
  // used_by counts and each doc's attached-by lists moved.
  qc.invalidateQueries({ queryKey: contextKeys.docs(repoId) });
  qc.invalidateQueries({ queryKey: contextKeys.contentAll(repoId) });
}

export function useSetAgentContext() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SetContextInput) => putAttachments("agent", input),
    onSuccess: (data, input) => applySaved(qc, "agent", input, data),
  });
}

export function useSetSkillContext() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SetContextInput) => putAttachments("skill", input),
    onSuccess: (data, input) => applySaved(qc, "skill", input, data),
  });
}

export interface AttachToggleInput {
  kind: ContextOwnerKind;
  ownerId: string;
  repoId: string;
  path: string;
  /** True to attach (append last), false to detach. */
  attach: boolean;
}

/**
 * "Attach to…" on the Project Context page: read the owner's current list,
 * append (or remove) the one path, then PUT the whole list (AC-57). The fetch
 * is fresh so a stale cache can't drop another tab's attachments.
 */
export function useAttachToggle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ kind, ownerId, repoId, path, attach }: AttachToggleInput) => {
      const current = await qc.fetchQuery({
        queryKey: ownerKey(kind, ownerId, repoId),
        queryFn: () => api.get<ContextAttachments>(ownerPath(kind, ownerId, repoId)),
        staleTime: 0,
      });
      const without = current.paths.filter((p) => p !== path);
      const paths = attach ? [...without, path] : without;
      return putAttachments(kind, { ownerId, repoId, paths });
    },
    onSuccess: (data, { kind, ownerId, repoId }) =>
      applySaved(qc, kind, { ownerId, repoId, paths: data.paths }, data),
  });
}
