/* Orchestration for the multi-agent results page: data, live events, URL state,
   column actions and the aria-live announcement. The view stays presentational. */
"use client";

import React from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { AgentColumn, FindingActionKind } from "@devdigest/shared";
import { useMultiAgentRun, useInvalidateMultiAgentRun } from "@/lib/hooks/multi-agent";
import { useCancelRun, useFindingAction, useRunEvents } from "@/lib/hooks/reviews";
import { useSetSearchParams } from "@/lib/search-params";
import { PARAM, TICK_MS } from "./constants";
import {
  activeRunIds,
  finishedRunIds,
  isActiveStatus,
  latestMessages,
  parseView,
  selectedColumn,
} from "./helpers";

/** True when the user prefers reduced motion (timers/animations should stop). */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);
  return reduced;
}

/** Current time in ms, ticking every second while `active` (frozen otherwise). */
function useNow(active: boolean): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

export function useMultiAgentResults(multiRunId: string) {
  const t = useTranslations("runs");
  const search = useSearchParams();
  const setParams = useSetSearchParams();
  const query = useMultiAgentRun(multiRunId);
  const invalidate = useInvalidateMultiAgentRun(multiRunId);
  const cancelRun = useCancelRun();
  const findingAction = useFindingAction();
  const reducedMotion = usePrefersReducedMotion();

  const run = query.data;
  const columns = React.useMemo<AgentColumn[]>(() => run?.columns ?? [], [run]);
  const activeIds = React.useMemo(() => activeRunIds(columns), [columns]);

  // ---- live events (AC-86): subscribe for every queued/running column ------
  const { events, running: streaming } = useRunEvents(activeIds);
  const liveMessages = React.useMemo(() => latestMessages(events, activeIds), [events, activeIds]);

  // Refresh once per column that finishes (AC-69, NFR-4), and once when the
  // whole stream closes after having been open.
  const seenFinished = React.useRef<Set<string>>(new Set());
  React.useEffect(() => {
    let fresh = false;
    for (const id of finishedRunIds(events)) {
      if (!seenFinished.current.has(id)) {
        seenFinished.current.add(id);
        fresh = true;
      }
    }
    if (fresh) void invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events]);
  const wasStreaming = React.useRef(false);
  React.useEffect(() => {
    if (wasStreaming.current && !streaming) void invalidate();
    wasStreaming.current = streaming;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streaming]);

  // ---- elapsed timer (AC-65) ------------------------------------------------
  const now = useNow(activeIds.length > 0 && !reducedMotion);

  // ---- polite announcement of column status changes only (NFR-9) -----------
  const [announcement, setAnnouncement] = React.useState("");
  const prevStatus = React.useRef<Map<string, string>>(new Map());
  React.useEffect(() => {
    const changes: string[] = [];
    for (const c of columns) {
      const before = prevStatus.current.get(c.run_id);
      if (before !== undefined && before !== c.status) {
        const label = c.status === "done" ? String(c.score ?? "") : t(`page.column.${c.status}`);
        changes.push(`${c.agent_name}: ${label}`);
      }
      prevStatus.current.set(c.run_id, c.status);
    }
    if (changes.length) setAnnouncement(changes.join(". "));
  }, [columns, t]);

  // ---- URL state ------------------------------------------------------------
  const view = parseView(search.get(PARAM.view));
  const traceParam = search.get(PARAM.trace);
  const agentParam = search.get(PARAM.agent);
  const focusFindingId = search.get(PARAM.finding);
  const traceColumn = columns.find((c) => c.run_id === traceParam) ?? null;
  const selected = selectedColumn(columns, agentParam);

  const setView = (v: string) => setParams({ [PARAM.view]: v });
  const selectAgent = (runId: string) => setParams({ [PARAM.agent]: runId, [PARAM.finding]: null });
  const openFinding = (col: AgentColumn, findingId: string) =>
    setParams({ [PARAM.view]: "tabs", [PARAM.agent]: col.run_id, [PARAM.finding]: findingId });

  // Trace drawer: remember the opener so focus returns on close (AC-95).
  const openerRef = React.useRef<HTMLElement | null>(null);
  const openTrace = (runId: string, opener: HTMLElement | null) => {
    openerRef.current = opener;
    setParams({ [PARAM.trace]: runId });
  };
  const closeTrace = () => {
    setParams({ [PARAM.trace]: null });
    const el = openerRef.current;
    if (el) setTimeout(() => el.focus(), 0);
  };

  const cancel = (runId: string) =>
    cancelRun.mutate(runId, { onSuccess: () => void invalidate() });

  const act = (findingId: string, action: FindingActionKind) =>
    findingAction.mutate(
      { findingId, action, prId: run?.pr_id },
      { onSuccess: () => void invalidate() },
    );

  return {
    query,
    run,
    columns,
    liveMessages,
    now,
    announcement,
    view,
    setView,
    selected,
    selectAgent,
    focusFindingId,
    openFinding,
    traceColumn,
    openTrace,
    closeTrace,
    cancel,
    act,
    actionPending: findingAction.isPending,
    reducedMotion,
    isActive: isActiveStatus,
  };
}
