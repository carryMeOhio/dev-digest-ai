/* CiTab — this agent's CI deployments: installations, Fail CI on, recent CI runs,
   and the entry points to the Export to CI wizard. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { Agent, CiFailOn, CiInstallation } from "@devdigest/shared";
import { CiRunsTable } from "@/components/ci/CiRunsTable";
import { ExportWizard } from "./_components/ExportWizard";
import { useCiTabState } from "./useCiTab";
import { s } from "./styles";

const FAIL_ON_VALUES: readonly CiFailOn[] = ["critical", "warning", "never"];
const FAIL_ON_KEY: Record<CiFailOn, string> = {
  critical: "failOnCritical",
  warning: "failOnWarning",
  never: "failOnNever",
  any: "failOnAny",
};
const RUN_ROWS = 20;

function relativeTime(iso: string | null): string {
  if (!iso) return "";
  const diff = Date.parse(iso) - Date.now();
  if (Number.isNaN(diff)) return "";
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400_000],
    ["hour", 3_600_000],
    ["minute", 60_000],
  ];
  const fmt = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [unit, ms] of units) {
    if (Math.abs(diff) >= ms) return fmt.format(Math.round(diff / ms), unit);
  }
  return fmt.format(0, "minute");
}

export function CiTab({ agent }: { agent: Agent }) {
  const t = useTranslations("ci.ciTab");
  const tab = useCiTabState(agent);

  if (tab.data.isError) {
    return <>
        <ErrorState body={t("loadError")} />
        <div style={{ display: "flex", justifyContent: "center" }}>
          <Button kind="secondary" icon="RefreshCw" onClick={() => void tab.data.refetch()}>
            {t("retry")}
          </Button>
        </div>
      </>;
  }
  if (tab.data.isLoading || !tab.data.data) {
    return (
      <div style={s.wrap} aria-label={t("loading")}>
        <Skeleton height={40} />
        <Skeleton height={40} />
      </div>
    );
  }

  const failOnValues: CiFailOn[] = agent.ci_fail_on === "any" ? [...FAIL_ON_VALUES, "any"] : [...FAIL_ON_VALUES];
  const noRepo = !tab.repoName;
  const hasInstallations = tab.installations.length > 0;
  const runs = tab.data.data.runs.slice(0, RUN_ROWS);

  const statusText = (i: CiInstallation) =>
    i.status === "active"
      ? [t("statusActive"), i.last_run_status ? t("lastRun", { status: i.last_run_status }) : "", relativeTime(i.last_run_at)]
          .filter(Boolean)
          .join(" · ")
      : t("statusPending");
  const statusIcon = (i: CiInstallation) => {
    if (i.status !== "active") return <Icon.Clock size={14} />;
    const st = (i.last_run_status ?? "").toLowerCase();
    if (st === "failed" || st === "error") return <Icon.XCircle size={14} />;
    if (st === "succeeded" || st === "success" || st === "no_findings") return <Icon.CheckCircle size={14} />;
    return <Icon.Clock size={14} />;
  };

  return (
    <div style={s.wrap}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("heading")}</h2>
        {hasInstallations && <Badge color="var(--accent)">{t("activeBadge", { count: tab.activeCount })}</Badge>}
        <div style={s.actions}>
          <Button kind="secondary" size="sm" disabled={!hasInstallations} onClick={() => tab.openWizard("update")}>
            {t("updateConfig")}
          </Button>
          <Button kind="primary" size="sm" icon="Plus" disabled={noRepo} onClick={() => tab.openWizard("add")}>
            {t("addToCi")}
          </Button>
        </div>
      </div>
      <div style={s.sub}>{t("subtitle")}</div>
      {noRepo && <div style={s.hint}>{t("noRepo")}</div>}

      {hasInstallations ? (
        <div style={s.list}>
          {tab.installations.map((i) => (
            <div key={i.id} style={s.row}>
              <span style={s.repo}>{i.repo}</span>
              <Badge>{t("ghaBadge")}</Badge>
              <span style={s.status}>
                {statusIcon(i)} {statusText(i)}
              </span>
              <span style={s.version}>{`v${i.agent_version}`}</span>
            </div>
          ))}
          <button type="button" style={s.addRow} disabled={noRepo} onClick={() => tab.openWizard("add")}>
            {t("addRepository")}
          </button>
        </div>
      ) : (
        <div style={s.sub}>{t("empty")}</div>
      )}

      <fieldset style={s.radios} role="radiogroup" aria-label={t("failOnLabel")}>
        <legend style={s.h3}>{t("failOnLabel")}</legend>
        {failOnValues.map((v) => (
          <label key={v} style={s.radio}>
            <input
              type="radio"
              name={`fail-ci-on-${agent.id}`}
              value={v}
              checked={tab.failOn === v}
              onChange={() => tab.setFailOn(v)}
            />
            {t(FAIL_ON_KEY[v])}
          </label>
        ))}
      </fieldset>
      <div style={s.hint}>{t("failOnHint")}</div>
      {tab.failOnError && (
        <div style={s.error} role="alert">
          {t("failOnError", { message: tab.failOnError })}
        </div>
      )}

      <h3 style={s.h3}>{t("runsHeading")}</h3>
      {runs.length > 0 && <CiRunsTable runs={runs} showAgent={false} />}

      {tab.wizard && (
        <ExportWizard
          agent={agent}
          mode={tab.wizard}
          installation={tab.activeInstallation}
          onClose={tab.closeWizard}
        />
      )}
    </div>
  );
}
