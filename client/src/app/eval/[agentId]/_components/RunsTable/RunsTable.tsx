/* Run history table. Completed runs carry a compare checkbox; a focusable
   toggle reveals model, provider and the prompt/dataset hashes. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Checkbox } from "@devdigest/ui";
import type { EvalRunSummary } from "@devdigest/shared";
import { CostCell } from "@/components/eval/CostCell";
import { RunProgress } from "@/components/eval/RunProgress";
import { RunStatus } from "@/components/eval/RunStatus";
import { pct, short } from "@/components/eval/helpers";
import { s } from "./styles";

const COLUMNS = [
  "select", "expand", "ranAt", "version", "scope", "status", "recall", "precision",
  "citation", "invalid", "pass", "cost",
] as const;

export function RunsTable({
  runs,
  selected,
  onToggle,
  onOpen,
}: {
  runs: EvalRunSummary[];
  selected: string[];
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("eval");
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());
  const flip = (id: string) =>
    setExpanded((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <table style={s.table}>
      <thead>
        <tr>
          {COLUMNS.map((c) => (
            <th key={c} style={s.th}>
              {c === "select" || c === "expand" ? <span style={s.hidden}>{t(`runs.col.${c}`)}</span> : t(`runs.col.${c}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {runs.map((r) => {
          const open = expanded.has(r.id);
          const when = new Date(r.started_at).toLocaleString();
          return (
            <React.Fragment key={r.id}>
              <tr style={s.row} onClick={() => onOpen(r.id)}>
                <td style={s.td} onClick={(e) => e.stopPropagation()}>
                  {r.status === "completed" && (
                    <Checkbox
                      checked={selected.includes(r.id)}
                      onChange={() => onToggle(r.id)}
                      label={<span style={s.hidden}>{t("runs.selectRun", { when })}</span>}
                    />
                  )}
                </td>
                <td style={s.td} onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    style={s.expandBtn}
                    aria-expanded={open}
                    aria-label={t("runs.details", { when })}
                    onClick={() => flip(r.id)}
                  >
                    {open ? "▾" : "▸"}
                  </button>
                </td>
                <td style={s.td}>{when}</td>
                <td style={s.td}>{t("dashboardView.version", { version: r.agent_version })}</td>
                <td style={s.td}>{t(`runs.scope.${r.scope}`)}</td>
                <td style={s.td}>
                  <RunStatus status={r.status} />
                  {r.status === "running" && (
                    <>
                      {" "}
                      <RunProgress done={r.cases_done} total={r.case_count} />
                    </>
                  )}
                </td>
                <td style={s.td} className="tnum">{pct(r.recall)}</td>
                <td style={s.td} className="tnum">{pct(r.precision)}</td>
                <td style={s.td} className="tnum">{pct(r.citation_accuracy)}</td>
                <td style={s.td} className="tnum">{r.invalid_citations}</td>
                <td style={s.td} className="tnum">{`${r.passed}/${r.total}`}</td>
                <td style={s.td}>
                  <CostCell cost={r.cost_usd} />
                </td>
              </tr>
              {open && (
                <tr>
                  <td style={s.td} colSpan={COLUMNS.length}>
                    <div style={s.extra}>
                      <span>{t("runs.model", { model: r.model })}</span>
                      <span>{t("runs.provider", { provider: r.provider })}</span>
                      <span className="mono">{t("runs.promptHash", { hash: short(r.prompt_hash) })}</span>
                      <span className="mono">{t("runs.datasetVersion", { hash: short(r.dataset_version) })}</span>
                    </div>
                  </td>
                </tr>
              )}
            </React.Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
