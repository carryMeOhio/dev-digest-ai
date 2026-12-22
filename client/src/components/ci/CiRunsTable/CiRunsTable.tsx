/* CiRunsTable — shared list of CI runs (CI Runs page and the agent CI tab).
   All values render as React text; links only for https://github.com/ URLs. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { CiRun } from "@devdigest/shared";
import { formatCost } from "@/lib/format";

const GITHUB_PREFIX = "https://github.com/";
const OWNER_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const DASH = "—";

const STATUS_KEY: Record<string, string> = {
  succeeded: "succeeded",
  no_findings: "noFindings",
  failed: "failed",
  running: "running",
};

const th: React.CSSProperties = {
  textAlign: "left",
  padding: "8px 10px",
  fontSize: 12,
  fontWeight: 600,
  color: "var(--text-secondary)",
  borderBottom: "1px solid var(--border)",
};
const td: React.CSSProperties = {
  padding: "10px",
  borderBottom: "1px solid var(--border)",
  verticalAlign: "top",
};

function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return DASH;
  if (seconds < 60) return `${Math.round(seconds)}s`;
  return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
}

export function CiRunsTable({ runs, showAgent }: { runs: CiRun[]; showAgent: boolean }) {
  const t = useTranslations("ci");

  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
      <thead>
        <tr>
          <th style={th}>{t("runs.table.timestamp")}</th>
          <th style={th}>{t("runs.table.pullRequest")}</th>
          <th style={th}>{t("runs.table.repository")}</th>
          {showAgent && <th style={th}>{t("runs.table.agent")}</th>}
          <th style={th}>{t("runs.table.verdict")}</th>
          <th style={th}>{t("runs.table.findings")}</th>
          <th style={th}>{t("runs.table.cost")}</th>
          <th style={th}>{t("runs.table.duration")}</th>
          <th style={th} />
        </tr>
      </thead>
      <tbody>
        {runs.map((r) => {
          const prLabel = r.pr_number != null ? `#${r.pr_number}` : DASH;
          const prLink =
            r.pr_number != null && r.repo && OWNER_REPO.test(r.repo)
              ? `${GITHUB_PREFIX}${r.repo}/pull/${r.pr_number}`
              : null;
          const statusKey = r.status ? STATUS_KEY[r.status] : undefined;
          const view = t("runs.view");
          return (
            <tr key={r.id}>
              <td style={td} className="tnum">
                {r.ran_at ? new Date(r.ran_at).toLocaleString() : DASH}
              </td>
              <td style={td}>
                {prLink ? (
                  <a href={prLink} target="_blank" rel="noopener noreferrer">
                    {prLabel}
                  </a>
                ) : (
                  prLabel
                )}
              </td>
              <td style={td}>{r.repo || DASH}</td>
              {showAgent && <td style={td}>{r.agent ? r.agent : t("runs.deletedAgent")}</td>}
              <td style={td}>
                {r.verdict ?? DASH}
                {r.status && (
                  <div style={{ color: "var(--text-secondary)", fontSize: 12 }}>
                    {statusKey ? t(`runs.status.${statusKey}`) : r.status}
                  </div>
                )}
              </td>
              <td style={td} className="tnum">
                {r.findings_count ?? DASH}
              </td>
              <td style={td} className="tnum">
                {formatCost(r.cost_usd)}
              </td>
              <td style={td} className="tnum">
                {formatDuration(r.duration_s)}
              </td>
              <td style={td}>
                {r.github_url && r.github_url.startsWith(GITHUB_PREFIX) ? (
                  <a href={r.github_url} target="_blank" rel="noopener noreferrer">
                    {view}
                  </a>
                ) : (
                  DASH
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
