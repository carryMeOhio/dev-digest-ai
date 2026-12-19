"use client";

import type { AgentColumn } from "@devdigest/shared";
import { AgentColumnCard } from "../AgentColumnCard";
import { s } from "../../styles";

export function ColumnsView({
  columns,
  liveMessages,
  now,
  onOpenFinding,
  onOpenTrace,
  onCancel,
}: {
  columns: AgentColumn[];
  liveMessages: Record<string, string>;
  now: number;
  onOpenFinding: (col: AgentColumn, findingId: string) => void;
  onOpenTrace: (runId: string, opener: HTMLElement | null) => void;
  onCancel: (runId: string) => void;
}) {
  return (
    <div style={s.columns}>
      {columns.map((col) => (
        <AgentColumnCard
          key={col.run_id}
          col={col}
          liveMessage={liveMessages[col.run_id]}
          now={now}
          onOpenFinding={onOpenFinding}
          onOpenTrace={onOpenTrace}
          onCancel={onCancel}
        />
      ))}
    </div>
  );
}
