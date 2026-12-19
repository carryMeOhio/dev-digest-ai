/* /multi-agent — Configure run: pick a PR, pick agents (with time/cost
   estimates), start a parallel multi-agent review. Results live at
   /multi-agent/:multiRunId. */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { formatCost, formatEstimateSeconds } from "@/lib/format";
import { MIN_AGENTS } from "./constants";
import { relativeAgo } from "./helpers";
import { s } from "./styles";
import { useConfigureRun } from "./useConfigureRun";
import { AgentEstimateCard } from "./_components/AgentEstimateCard";

export function ConfigureRunView() {
  const t = useTranslations("runs");
  const tp = useTranslations("prReview");
  const router = useRouter();
  const v = useConfigureRun();

  const noAgents = !v.agents.isLoading && !v.agents.isError && v.agentList.length === 0;
  const runLabel =
    v.checkedCount < MIN_AGENTS
      ? t("page.pickAtLeast")
      : t("page.runMulti", { count: v.checkedCount });

  return (
    <AppShell crumb={[{ label: t("page.crumb") }]}>
      <div style={s.page}>
        <h1 style={s.h1}>{t("page.title")}</h1>
        <p style={s.subtitle}>{t("page.subtitle")}</p>

        <section style={s.step}>
          <label htmlFor="multi-agent-pr" style={s.stepLabel}>
            1. {t("page.steps.pickPr")}
          </label>
          {v.pulls.isLoading ? (
            <Skeleton height={36} />
          ) : v.sortedPulls.length === 0 ? (
            <div style={s.placeholder}>
              {t("page.noPulls")}
              {v.repoId && (
                <>
                  {" · "}
                  <Link href={`/repos/${v.repoId}/pulls`} style={s.link}>
                    {tp("list.breadcrumb")}
                  </Link>
                </>
              )}
            </div>
          ) : (
            <select
              id="multi-agent-pr"
              style={s.select}
              value={v.prId ?? ""}
              onChange={(e) => v.selectPr(e.target.value)}
            >
              <option value="">{t("page.selectPr")}</option>
              {v.sortedPulls.map((p) => (
                <option key={p.id ?? p.number} value={p.id ?? ""}>
                  {t("page.prItem", { number: p.number, title: p.title })}
                  {p.status === "merged" || p.status === "closed"
                    ? ` (${tp(`list.status.${p.status}`)})`
                    : ""}
                </option>
              ))}
            </select>
          )}
          {v.latest && (
            <div style={s.latest}>
              <Link href={`/multi-agent/${v.latest.id}`} style={s.link}>
                {t("page.viewLatest")}
              </Link>{" "}
              <span style={s.estimate}>· {relativeAgo(v.latest.ran_at)}</span>
            </div>
          )}
        </section>

        <section style={s.step}>
          <div style={s.agentsHeader}>
            <span style={s.stepLabel}>2. {t("page.steps.pickAgents")}</span>
            {v.prId && v.agentList.length > 0 && (
              <Button kind="ghost" size="sm" onClick={v.selectAll}>
                {t("page.selectAll")}
              </Button>
            )}
          </div>
          {!v.prId ? (
            <div style={s.placeholder}>{t("page.pickPrFirst")}</div>
          ) : v.agents.isLoading ? (
            <div style={s.list}>
              <Skeleton height={64} />
              <Skeleton height={64} />
            </div>
          ) : v.agents.isError ? (
            <ErrorState body={t("page.estimatesUnavailable")} onRetry={() => v.agents.refetch()} />
          ) : noAgents ? (
            <EmptyState
              icon="Cpu"
              title={t("page.noAgents.title")}
              body={t("page.noAgents.body")}
              cta={t("page.noAgents.cta")}
              onCta={() => router.push("/agents")}
            />
          ) : (
            <>
              {v.estimates.isError && (
                <div style={s.estimatesError}>
                  <span>{t("page.estimatesUnavailable")}</span>
                  <Button kind="ghost" size="sm" onClick={() => v.estimates.refetch()}>
                    {t("page.retry")}
                  </Button>
                </div>
              )}
              <div style={s.list}>
                {v.agentList.map((a) => (
                  <AgentEstimateCard
                    key={a.id}
                    name={a.name}
                    checked={v.checkedIds.has(a.id)}
                    estimate={v.byAgent.get(a.id)}
                    onChange={(on) => v.toggle(a.id, on)}
                  />
                ))}
              </div>
            </>
          )}
        </section>

        <section style={s.step}>
          <span style={s.stepLabel}>3. {t("page.steps.run")}</span>
          <div style={s.footer}>
            <Button kind="primary" disabled={!v.canRun} loading={v.isStarting} onClick={v.run}>
              {runLabel}
            </Button>
            {v.prId && v.line && v.line.withoutEstimate < v.checkedCount && (
              <span style={s.estimate}>
                {t("page.estimate", {
                  time: `${formatEstimateSeconds(v.line.timeMs)}`,
                  cost: formatCost(v.line.cost),
                })}
              </span>
            )}
            {v.prId && v.withoutEstimate > 0 && (
              <span style={s.estimate}>{t("page.withoutEstimate", { n: v.withoutEstimate })}</span>
            )}
            {v.prId && v.checkedCount > 0 && v.line && v.line.withoutEstimate >= v.checkedCount && (
              <span style={s.estimate}>{t("page.noEstimateYet")}</span>
            )}
          </div>
          {v.activeRunId && (
            <div role="alert" style={s.error}>
              {t("page.alreadyRunning")}{" "}
              <Link href={`/multi-agent/${v.activeRunId}`} style={s.link}>
                {t("page.viewIt")}
              </Link>
            </div>
          )}
          {v.errorMessage && (
            <div role="alert" style={s.error}>
              {v.errorMessage}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
