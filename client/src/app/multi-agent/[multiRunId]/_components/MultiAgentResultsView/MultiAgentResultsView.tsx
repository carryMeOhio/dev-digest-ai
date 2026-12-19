/* /multi-agent/:multiRunId — results of one multi-agent run. Columns / Tabs
   views of every agent's output, the "Where agents disagree" groups, and the
   shared Run Trace drawer. Orchestration lives in useMultiAgentResults. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import RunTraceDrawer from "@/components/run-trace/RunTraceDrawer";
import { ApiError } from "@/lib/api";
import { SKELETON_COLUMNS } from "./constants";
import { isActiveStatus } from "./helpers";
import { s } from "./styles";
import { useMultiAgentResults } from "./useMultiAgentResults";
import { ResultsHeader } from "./_components/ResultsHeader";
import { ColumnsView } from "./_components/ColumnsView";
import { TabsView } from "./_components/TabsView";
import { DisagreeSection } from "./_components/DisagreeSection";

export function MultiAgentResultsView({ multiRunId }: { multiRunId: string }) {
  const t = useTranslations("runs");
  const r = useMultiAgentResults(multiRunId);
  const crumb = [{ label: t("page.crumb") }];

  if (r.query.isPending) {
    return (
      <AppShell crumb={crumb}>
        <div style={s.page} aria-busy="true">
          <div style={s.columns}>
            {Array.from({ length: SKELETON_COLUMNS }, (_, i) => (
              <div key={i} style={s.skeletonCol}>
                <Skeleton height={18} width="60%" />
                <Skeleton height={12} width="40%" />
                <Skeleton height={60} />
              </div>
            ))}
          </div>
        </div>
      </AppShell>
    );
  }

  if (r.query.isError || !r.run) {
    const notFound = r.query.error instanceof ApiError && r.query.error.status === 404;
    return (
      <AppShell crumb={crumb}>
        <div style={s.stateWrap}>
          {notFound ? (
            <>
              <ErrorState title={t("page.notFound")} />
              <Link href="/multi-agent" style={s.backLink}>
                {t("page.configureRun")}
              </Link>
            </>
          ) : (
            <ErrorState
              body={r.query.error instanceof Error ? r.query.error.message : undefined}
              onRetry={() => void r.query.refetch()}
            />
          )}
        </div>
      </AppShell>
    );
  }

  const run = r.run;
  const trace = r.traceColumn;

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <ResultsHeader run={run} view={r.view} onView={r.setView} />
        <div aria-live="polite" role="status" style={s.srOnly}>
          {r.announcement}
        </div>

        {r.view === "columns" ? (
          <ColumnsView
            columns={run.columns}
            liveMessages={r.liveMessages}
            now={r.now}
            onOpenFinding={r.openFinding}
            onOpenTrace={r.openTrace}
            onCancel={r.cancel}
          />
        ) : (
          <TabsView
            columns={run.columns}
            selected={r.selected}
            focusFindingId={r.focusFindingId}
            onSelect={r.selectAgent}
            onAction={r.act}
            pending={r.actionPending}
            onOpenTrace={r.openTrace}
          />
        )}

        <DisagreeSection groups={run.groups} columns={run.columns} />
      </div>

      {trace && (
        <RunTraceDrawer
          runId={trace.run_id}
          agentName={trace.agent_name}
          prNumber={run.pr_number}
          findings={trace.findings}
          running={isActiveStatus(trace.status)}
          onClose={r.closeTrace}
        />
      )}
    </AppShell>
  );
}
