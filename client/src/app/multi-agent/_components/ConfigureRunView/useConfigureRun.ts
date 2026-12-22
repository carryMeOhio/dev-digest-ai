/* Orchestration for the Configure run page: PR selection (?pr), agent
   selection, estimates, and the start mutation. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useActiveRepo } from "@/lib/repo-context";
import { usePulls } from "@/lib/hooks/pulls";
import { useAgents } from "@/lib/hooks/agents";
import {
  multiRunActiveId,
  useAgentEstimates,
  useLatestMultiAgentRun,
  useStartMultiAgentRun,
} from "@/lib/hooks/multi-agent";
import { useSetSearchParam } from "@/lib/search-params";
import { DEFAULT_CONCURRENCY, MIN_AGENTS, PR_PARAM } from "./constants";
import { estimateLine, resolveSelectedPr, sortPullsNewestFirst } from "./helpers";

export function useConfigureRun() {
  const router = useRouter();
  const search = useSearchParams();
  const setParam = useSetSearchParam();
  const { repoId } = useActiveRepo();
  const pulls = usePulls(repoId);
  const agents = useAgents();

  const sortedPulls = React.useMemo(() => sortPullsNewestFirst(pulls.data ?? []), [pulls.data]);
  const pr = resolveSelectedPr(sortedPulls, search.get(PR_PARAM));
  const prId = pr?.id ?? null;

  const estimates = useAgentEstimates(prId);
  const latest = useLatestMultiAgentRun(prId);
  const start = useStartMultiAgentRun(prId);

  // null = untouched: default to every enabled agent.
  const [override, setOverride] = React.useState<Set<string> | null>(null);
  const agentList = agents.data ?? [];
  const checkedIds = React.useMemo(
    () => override ?? new Set(agentList.filter((a) => a.enabled).map((a) => a.id)),
    [override, agentList],
  );

  const toggle = (id: string, on: boolean) => {
    const next = new Set(checkedIds);
    if (on) next.add(id);
    else next.delete(id);
    setOverride(next);
  };
  const selectAll = () => setOverride(new Set(agentList.map((a) => a.id)));

  const byAgent = new Map((estimates.data?.estimates ?? []).map((e) => [e.agent_id, e]));
  const cap = estimates.data?.concurrency ?? DEFAULT_CONCURRENCY;
  const checkedEstimates = agentList
    .filter((a) => checkedIds.has(a.id))
    .map((a) => byAgent.get(a.id))
    .filter((e): e is NonNullable<typeof e> => !!e);
  // Agents checked but absent from the estimates response count as "without estimate".
  const missing = agentList.filter((a) => checkedIds.has(a.id) && !byAgent.has(a.id)).length;
  const line = estimateLine(checkedEstimates, cap);
  const withoutEstimate = (line?.withoutEstimate ?? 0) + (estimates.isError ? 0 : missing);

  const checkedCount = agentList.filter((a) => checkedIds.has(a.id)).length;
  const canRun = !!prId && checkedCount >= MIN_AGENTS && !start.isPending;

  const [activeRunId, setActiveRunId] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const run = async () => {
    if (!canRun) return;
    setActiveRunId(null);
    setErrorMessage(null);
    const ids = agentList.filter((a) => checkedIds.has(a.id)).map((a) => a.id);
    try {
      const res = await start.mutateAsync(ids);
      router.push(`/multi-agent/${res.id}`);
    } catch (err) {
      const active = multiRunActiveId(err);
      if (active) setActiveRunId(active);
      else setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  return {
    repoId,
    pulls,
    sortedPulls,
    pr,
    prId,
    selectPr: (id: string) => setParam(PR_PARAM, id || null),
    agents,
    agentList,
    checkedIds,
    checkedCount,
    toggle,
    selectAll,
    estimates,
    byAgent,
    line,
    withoutEstimate,
    latest: latest.data ?? null,
    canRun,
    isStarting: start.isPending,
    run,
    activeRunId,
    errorMessage,
  };
}
