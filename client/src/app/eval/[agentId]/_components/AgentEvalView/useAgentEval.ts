/* Orchestration for /eval/:agentId: agent picker, window, run history, compare
   selection (preselected to the two newest full runs) and the run action. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useAgents } from "@/lib/hooks/agents";
import { useEvalCases, useEvalRuns, useStartEvalRun } from "@/lib/hooks/eval";
import { fullCompleted, preselectCompare, regressions } from "@/components/eval/helpers";

export const WINDOW_OPTIONS = [7, 30, 90] as const;
const DEFAULT_WINDOW = 30;

export function useAgentEval(agentId: string) {
  const router = useRouter();
  const agents = useAgents();
  const [days, setDays] = React.useState<number>(DEFAULT_WINDOW);
  const runs = useEvalRuns(agentId, days);
  const cases = useEvalCases(agentId);
  const start = useStartEvalRun(agentId);

  const [selected, setSelected] = React.useState<string[]>([]);
  const [openRunId, setOpenRunId] = React.useState<string | null>(null);
  const [comparing, setComparing] = React.useState(false);

  // Preselect the two newest full runs once per agent (AC-79).
  const preselected = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!runs.data || preselected.current === agentId) return;
    preselected.current = agentId;
    setSelected(preselectCompare(runs.data.runs));
    setOpenRunId(null);
  }, [runs.data, agentId]);

  const runList = runs.data?.runs ?? [];
  const activeRun = runList.find((r) => r.status === "running") ?? null;
  const confirmedCount = cases.data?.confirmed_count ?? 0;
  const runBusy = !!activeRun || start.isPending;
  // Chronological, for the chart (AC-55).
  const chartRuns = React.useMemo(() => [...fullCompleted(runList)].reverse(), [runList]);

  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return {
    agents,
    agent: agents.data?.find((a) => a.id === agentId) ?? null,
    days,
    setDays,
    runs,
    runList,
    activeRun,
    chartRuns,
    regressions: regressions(runList),
    confirmedCount,
    runBusy,
    startError: start.error,
    runAll: () => start.mutate({}),
    selected,
    toggle,
    canCompare: selected.length === 2,
    comparing,
    openCompare: () => setComparing(true),
    closeCompare: () => setComparing(false),
    openRunId,
    openRun: setOpenRunId,
    closeRun: () => setOpenRunId(null),
    pickAgent: (id: string) => router.push(`/eval/${id}`),
  };
}
