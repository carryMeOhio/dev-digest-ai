"use client";

import { useTranslations } from "next-intl";
import { MetricCard } from "@devdigest/ui";
import type { EvalRunSummary } from "@devdigest/shared";
import { fullCompleted, pct, tileDeltas } from "../helpers";
import { s } from "./styles";

function Delta({ points }: { points: number | null }) {
  if (points == null) return null;
  const up = points > 0;
  const text = points === 0 ? "0pt" : `${up ? "▲" : "▼"} ${Math.abs(points)}pt`;
  return <span style={s.delta(points)}>{text}</span>;
}

/** Four KPI tiles for the latest full completed run, with deltas vs the previous one. */
export function MetricTiles({ runs }: { runs: EvalRunSummary[] }) {
  const t = useTranslations("eval");
  const [latest] = fullCompleted(runs);
  const d = tileDeltas(runs);
  const tiles = [
    { key: "recall", label: t("dashboard.metrics.recall"), value: latest?.recall ?? null, delta: d.recall },
    { key: "precision", label: t("dashboard.metrics.precision"), value: latest?.precision ?? null, delta: d.precision },
    { key: "citation", label: t("dashboard.metrics.citationAccuracy"), value: latest?.citation_accuracy ?? null, delta: d.citation_accuracy },
  ];
  return (
    <div style={s.row}>
      {tiles.map((x) => (
        <div key={x.key} style={s.tile} aria-label={`${x.label} ${x.value == null ? "—" : pct(x.value) + "%"}`}>
          <MetricCard label={x.label} value={x.value == null ? "—" : pct(x.value)} suffix={x.value == null ? undefined : "%"} />
          <Delta points={x.delta} />
        </div>
      ))}
      <div style={s.tile} aria-label={`${t("tiles.passed")} ${latest ? `${latest.passed}/${latest.total}` : "—"}`}>
        <MetricCard label={t("tiles.passed")} value={latest ? `${latest.passed}/${latest.total}` : "—"} />
      </div>
    </div>
  );
}
