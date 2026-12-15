/* Orchestration for the agent's Evals tab: queries, run/delete/confirm actions,
   and which modal (editor / delete confirm) is open. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { Agent, EvalCase } from "@devdigest/shared";
import {
  useConfirmEvalCase,
  useDeleteEvalCase,
  useEvalCases,
  useEvalRuns,
  useStartEvalRun,
} from "@/lib/hooks/eval";
import { useSetSearchParam } from "@/lib/search-params";

const RUNS_WINDOW_DAYS = 90;

export function useEvalsTab(agent: Agent) {
  const router = useRouter();
  const search = useSearchParams();
  const setParam = useSetSearchParam();
  const cases = useEvalCases(agent.id);
  const runs = useEvalRuns(agent.id, RUNS_WINDOW_DAYS);
  const start = useStartEvalRun(agent.id);
  const del = useDeleteEvalCase();
  const confirm = useConfirmEvalCase();

  // null = closed, "new" = manual create, EvalCase = edit
  const [editing, setEditing] = React.useState<EvalCase | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<EvalCase | null>(null);
  const [confirming, setConfirming] = React.useState<EvalCase | null>(null);

  // Deep link from a FindingCard: ?tab=evals&case=<id> opens that case once.
  const caseParam = search.get("case");
  const handled = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!caseParam || handled.current === caseParam) return;
    const found = cases.data?.cases.find((c) => c.id === caseParam);
    if (found) {
      handled.current = caseParam;
      setEditing(found);
    }
  }, [caseParam, cases.data]);

  const runList = runs.data?.runs ?? [];
  const activeRun = runList.find((r) => r.status === "running") ?? null;
  const runBusy = !!activeRun || start.isPending;

  const closeEditor = () => {
    setEditing(null);
    if (caseParam) setParam("case", null);
  };

  return {
    cases,
    runs,
    runList,
    activeRun,
    runBusy,
    editing,
    deleting,
    confirming,
    startError: start.error,
    openNew: () => setEditing("new"),
    openEdit: (c: EvalCase) => setEditing(c),
    closeEditor,
    askDelete: (c: EvalCase) => setDeleting(c),
    cancelDelete: () => setDeleting(null),
    doDelete: () => {
      if (!deleting) return;
      del.mutate(deleting.id, { onSettled: () => setDeleting(null) });
    },
    deleteBusy: del.isPending,
    askConfirm: (c: EvalCase) => setConfirming(c),
    cancelConfirm: () => setConfirming(null),
    doConfirm: () => {
      if (!confirming) return;
      confirm.mutate(confirming.id, { onSettled: () => setConfirming(null) });
    },
    confirmBusy: confirm.isPending,
    runAll: () => start.mutate({}),
    runOne: (c: EvalCase) => start.mutate({ case_ids: [c.id] }),
    openDashboard: () => router.push(`/eval/${agent.id}`),
  };
}
