/* /eval — workspace Eval Dashboard: one row per agent with eval cases, plus the
   most recent runs. Rows open the per-agent page at /eval/:agentId. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton, Sparkline } from "@devdigest/ui";
import type { EvalDashboardAgent } from "@devdigest/shared";
import { AppShell } from "@/components/app-shell";
import { RunStatus } from "@/components/eval/RunStatus";
import { pct } from "@/components/eval/helpers";
import { useEvalDashboard } from "@/lib/hooks/eval";
import { s } from "./styles";

function AgentRow({ agent, onOpen }: { agent: EvalDashboardAgent; onOpen: () => void }) {
  const t = useTranslations("eval");
  const last = agent.last_run;
  const recall = last?.recall ?? null;
  return (
    <button type="button" style={s.row} onClick={onOpen}>
      <span>
        <div style={s.name}>{agent.name}</div>
        <div style={s.muted}>{agent.model}</div>
        {agent.draft_count > 0 && (
          <div style={s.muted}>{t("drafts.awaiting", { count: agent.draft_count })}</div>
        )}
      </span>
      <span>
        {last ? (
          <>
            <div>{t("dashboardView.version", { version: last.agent_version })}</div>
            <div style={s.muted}>{new Date(last.started_at).toLocaleString()}</div>
          </>
        ) : (
          <span style={s.muted}>{t("dashboardView.noRunYet")}</span>
        )}
      </span>
      <span className="tnum">{last ? `${last.passed}/${last.total}` : "—"}</span>
      <span style={s.spark} aria-label={t("dashboardView.recallTrend", { value: pct(recall) })}>
        <Sparkline data={agent.recall_series} w={64} h={22} />
        <span className="tnum">{recall == null ? "—" : `${pct(recall)}%`}</span>
      </span>
      <span className="tnum" style={s.muted}>
        {t("dashboardView.metricsLine", {
          recall: pct(last?.recall),
          precision: pct(last?.precision),
          citation: pct(last?.citation_accuracy),
        })}
      </span>
    </button>
  );
}

export function EvalDashboardView() {
  const t = useTranslations("eval");
  const router = useRouter();
  const { data, isLoading, isError, refetch } = useEvalDashboard();

  return (
    <AppShell crumb={[{ label: t("page.crumbSkillsLab") }, { label: t("page.crumbEvalDashboard") }]}>
      <div style={s.page}>
        <h1 style={s.h1}>{t("dashboard.defaultTitle")}</h1>
        <p style={s.subtitle}>{t("dashboardView.subtitle")}</p>

        {isLoading && (
          <div style={s.list} aria-label={t("dashboard.loading")}>
            <Skeleton height={56} />
            <Skeleton height={56} />
          </div>
        )}
        {isError && <ErrorState body={t("loadError.message")} onRetry={() => void refetch()} />}

        {data && !data.has_cases && (
          <EmptyState
            icon="FlaskConical"
            title={t("empty.title")}
            body={t("empty.body")}
            cta={t("dashboardView.emptyCta")}
            onCta={() => router.push("/agents")}
          />
        )}

        {data && data.has_cases && (
          <>
            <div style={s.list}>
              {data.agents.map((a) => (
                <AgentRow key={a.agent_id} agent={a} onOpen={() => router.push(`/eval/${a.agent_id}`)} />
              ))}
            </div>

            <h2 style={s.h2}>{t("dashboard.recentRuns")}</h2>
            {data.recent_runs.length === 0 ? (
              <p style={s.muted}>{t("dashboard.noRuns")}</p>
            ) : (
              <table style={s.table}>
                <thead>
                  <tr>
                    {(["agent", "ranAt", "version", "status", "scope", "recall", "precision", "citation", "pass"] as const).map(
                      (k) => (
                        <th key={k} style={s.th}>
                          {t(`dashboardView.col.${k}`)}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {data.recent_runs.map((r) => (
                    <tr key={r.id}>
                      <td style={s.td}>{r.agent_name ?? "—"}</td>
                      <td style={s.td}>{new Date(r.started_at).toLocaleString()}</td>
                      <td style={s.td}>{t("dashboardView.version", { version: r.agent_version })}</td>
                      <td style={s.td}>
                        <RunStatus status={r.status} />
                      </td>
                      <td style={s.td}>{t(`runs.scope.${r.scope}`)}</td>
                      <td style={s.td} className="tnum">{pct(r.recall)}</td>
                      <td style={s.td} className="tnum">{pct(r.precision)}</td>
                      <td style={s.td} className="tnum">{pct(r.citation_accuracy)}</td>
                      <td style={s.td} className="tnum">{`${r.passed}/${r.total}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
