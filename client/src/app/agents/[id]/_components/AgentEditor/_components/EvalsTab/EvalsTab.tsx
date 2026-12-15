/* EvalsTab — this agent's eval cases, latest metrics, and run controls.
   Cases are confirmed gold examples; drafts need a Confirm before they run. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { CaseRow } from "@/components/eval/CaseRow";
import { ConfirmDialog } from "@/components/eval/ConfirmDialog";
import { MetricTiles } from "@/components/eval/MetricTiles";
import { RunProgress } from "@/components/eval/RunProgress";
import { EvalCaseEditor } from "@/components/eval/EvalCaseEditor";
import { useEvalsTab } from "./useEvalsTab";
import { s } from "./styles";

export function EvalsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("eval");
  const tab = useEvalsTab(agent);

  if (tab.cases.isError) {
    return (
      <ErrorState
        body={t("loadError.message")}
        onRetry={() => {
          void tab.cases.refetch();
        }}
      />
    );
  }
  if (tab.cases.isLoading || !tab.cases.data) {
    return (
      <div style={s.wrap} aria-label={t("evalsTab.loadingCases")}>
        <Skeleton height={40} />
        <Skeleton height={40} />
      </div>
    );
  }

  const { cases, confirmed_count, draft_count } = tab.cases.data;
  const editingCase = tab.editing && tab.editing !== "new" ? tab.editing : null;

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("evalsTab.casesHeading")}</h2>
        <Badge color="var(--accent)">{t("evalsTab.caseCount", { count: confirmed_count })}</Badge>
        {draft_count > 0 && <Badge color="var(--text-secondary)">{t("drafts.awaiting", { count: draft_count })}</Badge>}
        {tab.activeRun && (
          <RunProgress done={tab.activeRun.cases_done} total={tab.activeRun.case_count} />
        )}
        <div style={s.actions}>
          <Button kind="ghost" size="sm" icon="BarChart" onClick={tab.openDashboard}>
            {t("evalsTab.viewDashboard")}
          </Button>
          <Button kind="secondary" size="sm" icon="Plus" onClick={tab.openNew}>
            {t("evalsTab.newCase")}
          </Button>
          <Button
            kind="primary"
            size="sm"
            icon="Play"
            disabled={tab.runBusy || confirmed_count === 0}
            onClick={tab.runAll}
          >
            {tab.runBusy ? t("evalsTab.running") : t("evalsTab.runAll")}
          </Button>
        </div>
      </div>
      <div style={s.sub}>{t("evalsTab.metricsSubtitle")}</div>

      <MetricTiles runs={tab.runList} />

      {tab.startError && (
        <div style={s.error} role="alert">
          {t("evalsTab.runError", {
            message: tab.startError.message,
          })}
        </div>
      )}

      {cases.length === 0 ? (
        <EmptyState icon="FlaskConical" title={t("empty.title")} body={t("evalsTab.emptyCases")} />
      ) : (
        <div style={s.list}>
          {cases.map((c) => (
            <div key={c.id} style={s.item}>
              <div style={s.itemRow}>
                <CaseRow
                  c={c}
                  disabled={tab.runBusy}
                  onRun={() => tab.runOne(c)}
                  onEdit={() => tab.openEdit(c)}
                  onDelete={() => tab.askDelete(c)}
                />
              </div>
              {c.status === "draft" && (
                <Button kind="primary" size="sm" onClick={() => tab.askConfirm(c)}>
                  {t("evalsTab.confirmCase")}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab.editing && (
        <EvalCaseEditor
          agentId={agent.id}
          evalCase={editingCase}
          runDisabled={tab.runBusy}
          onClose={tab.closeEditor}
        />
      )}
      {tab.deleting && (
        <ConfirmDialog
          title={t("confirm.deleteTitle")}
          body={t("confirm.deleteBody", { name: tab.deleting.name })}
          confirmLabel={t("caseRow.delete")}
          busy={tab.deleteBusy}
          onConfirm={tab.doDelete}
          onCancel={tab.cancelDelete}
        />
      )}
      {tab.confirming && (
        <ConfirmDialog
          title={t("confirm.confirmTitle")}
          body={t("confirm.confirmBody", { name: tab.confirming.name })}
          confirmLabel={t("confirm.confirm")}
          busy={tab.confirmBusy}
          onConfirm={tab.doConfirm}
          onCancel={tab.cancelConfirm}
        />
      )}
    </div>
  );
}
