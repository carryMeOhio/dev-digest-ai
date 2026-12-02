"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { DownstreamImpact } from "@devdigest/shared";
import { MermaidDiagram } from "@/components/mermaid-diagram";
import { buildBlastMermaid } from "../../helpers";

/** Graph view: symbol -> callers / endpoints / crons as a mermaid flowchart. */
export function BlastGraph({ downstream }: { downstream: DownstreamImpact[] }) {
  const t = useTranslations("blast");
  const chart = React.useMemo(() => buildBlastMermaid(downstream), [downstream]);
  if (!chart) return <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>{t("graph.empty")}</p>;
  return (
    <div role="img" aria-label={t("graph.ariaLabel")}>
      <MermaidDiagram chart={chart} />
    </div>
  );
}
