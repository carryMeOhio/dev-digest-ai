/* /eval/:agentId — one agent's eval history: metric tiles, trend chart, run
   table with a two-run Compare, and per-run case results. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, LineChart, SelectInput, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { MetricTiles } from "@/components/eval/MetricTiles";
import { RunProgress } from "@/components/eval/RunProgress";
import { RunsTable } from "../RunsTable";
import { RunDetail } from "../RunDetail";
import { CompareModal } from "../CompareModal";
import { useAgentEval, WINDOW_OPTIONS } from "./useAgentEval";
import { s } from "./styles";

export function AgentEvalView({ agentId }: { agentId: string }) {
  const t = useTranslations("eval");
  const v = useAgentEval(agentId);

  const series = [
    { name: t("dashboard.legend.recall"), color: "var(--accent)", data: v.chartRuns.map((r) => r.recall ?? 0) },
    { name: t("dashboard.legend.precision"), color: "var(--ok)", data: v.chartRuns.map((r) => r.precision ?? 0) },
    { name: t("dashboard.legend.citation"), color: "var(--text-secondary)", data: v.chartRuns.map((r) => r.citation_accuracy ?? 0) },
  ];
  const [selA, selB] = v.selected;

  return (
    <AppShell
      crumb={[
        { label: t("page.crumbSkillsLab") },
        { label: t("page.crumbEvalDashboard") },
        { label: v.agent?.name ?? "…" },
      ]}
    >
      <div style={s.page}>
        <div style={s.header}>
          <h1 style={s.h1}>{v.agent?.name ?? t("dashboard.defaultTitle")}</h1>
          <div style={s.picker}>
            <SelectInput
              mono={false}
              value={agentId}
              onChange={v.pickAgent}
              options={(v.agents.data ?? []).map((a) => ({ value: a.id, label: a.name }))}
            />
          </div>
          <div style={s.windowSel}>
            <SelectInput
              mono={false}
              value={String(v.days)}
              onChange={(x) => v.setDays(Number(x))}
              options={WINDOW_OPTIONS.map((d) => ({ value: String(d), label: t("agentView.window", { days: d }) }))}
            />
          </div>
          <div style={s.actions}>
            {v.activeRun && <RunProgress done={v.activeRun.cases_done} total={v.activeRun.case_count} />}
            <Button kind="secondary" size="sm" disabled={!v.canCompare} onClick={v.openCompare}>
              {t("agentView.compare")}
            </Button>
            <Button
              kind="primary"
              size="sm"
              icon="Play"
              disabled={v.runBusy || v.confirmedCount === 0}
              onClick={v.runAll}
            >
              {v.runBusy ? t("evalsTab.running") : t("agentView.runEval", { count: v.confirmedCount })}
            </Button>
          </div>
        </div>

        {v.startError && (
          <div style={s.error} role="alert">
            {t("evalsTab.runError", { message: v.startError.message })}
          </div>
        )}

        {v.runs.isError && <ErrorState body={t("loadError.message")} onRetry={() => void v.runs.refetch()} />}
        {v.runs.isLoading && <Skeleton height={120} />}

        {v.runs.data && (
          <>
            {v.regressions.map((r) => (
              <div key={r.metric} style={s.banner} role="status">
                {t("agentView.regression", {
                  metric: t(`agentView.metric.${r.metric}`),
                  points: r.points,
                  version: r.agentVersion,
                })}
              </div>
            ))}

            <MetricTiles runs={v.runList} />

            {v.chartRuns.length > 0 && (
              <section aria-label={t("dashboard.metricTrend")}>
                <h2 style={s.h2}>{t("dashboard.metricTrend")}</h2>
                <div style={s.legend}>
                  {series.map((x) => (
                    <span key={x.name} style={{ color: x.color }}>
                      {x.name}
                    </span>
                  ))}
                </div>
                <LineChart series={series} yMin={0} yMax={1} />
              </section>
            )}

            {v.runList.length === 0 ? (
              <EmptyState icon="FlaskConical" title={t("dashboard.noRuns")} body={t("agentView.noRunsBody")} />
            ) : (
              <RunsTable
                runs={v.runList}
                selected={v.selected}
                onToggle={v.toggle}
                onOpen={v.openRun}
              />
            )}

            {v.openRunId && <RunDetail runId={v.openRunId} onClose={v.closeRun} />}
          </>
        )}

        {v.comparing && selA && selB && <CompareModal a={selA} b={selB} onClose={v.closeCompare} />}
      </div>
    </AppShell>
  );
}
