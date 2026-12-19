/* Tabs mode: one tab per agent (arrow-key roving tabindex), a summary card and
   the shared FindingCard list. Learn is a disabled placeholder (no Reply). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { AgentColumn, FindingActionKind } from "@devdigest/shared";
import { FindingCard } from "@/components/findings/FindingCard";
import { sortColumnFindings } from "../../helpers";
import { s } from "../../styles";
import { AgentSummaryCard } from "../AgentSummaryCard";

export function TabsView({
  columns,
  selected,
  focusFindingId,
  onSelect,
  onAction,
  pending,
  onOpenTrace,
}: {
  columns: AgentColumn[];
  selected: AgentColumn | null;
  focusFindingId: string | null;
  onSelect: (runId: string) => void;
  onAction: (findingId: string, action: FindingActionKind) => void;
  pending: boolean;
  onOpenTrace: (runId: string, opener: HTMLElement | null) => void;
}) {
  const t = useTranslations("runs");
  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const focusRef = React.useRef<HTMLDivElement | null>(null);

  // Focus the finding the user clicked in Columns mode (AC-72).
  React.useEffect(() => {
    focusRef.current?.focus();
  }, [focusFindingId, selected?.run_id]);

  if (!selected) return null;

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    let next = index;
    if (e.key === "ArrowRight") next = (index + 1) % columns.length;
    else if (e.key === "ArrowLeft") next = (index - 1 + columns.length) % columns.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = columns.length - 1;
    else return;
    e.preventDefault();
    const target = columns[next];
    if (!target) return;
    onSelect(target.run_id);
    tabRefs.current[target.run_id]?.focus();
  };

  const findings = sortColumnFindings(selected.findings);

  return (
    <div>
      <div role="tablist" style={s.tabList}>
        {columns.map((c, i) => {
          const on = c.run_id === selected.run_id;
          const suffix = c.status === "done" ? (c.score != null ? ` ${c.score}` : "") : ` · ${t(`page.column.${c.status}`)}`;
          return (
            <button
              key={c.run_id}
              ref={(el) => {
                tabRefs.current[c.run_id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              style={s.tab(on)}
              onClick={() => onSelect(c.run_id)}
              onKeyDown={(e) => onKeyDown(e, i)}
            >
              {c.agent_name}
              {suffix}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" style={s.panel}>
        <AgentSummaryCard col={selected} onOpenTrace={onOpenTrace} />
        {selected.status === "done" && findings.length === 0 && (
          <div style={s.muted}>{t("page.column.noFindings")}</div>
        )}
        {findings.map((f) => {
          const isFocus = f.id === focusFindingId;
          return (
            <div key={f.id} ref={isFocus ? focusRef : undefined} tabIndex={-1} style={s.cardWrap}>
              <FindingCard
                f={f}
                focused={isFocus}
                defaultExpanded={isFocus}
                pending={pending}
                onAction={(action) => onAction(f.id, action)}
              />
              <div style={s.learnRow}>
                <Button
                  kind="ghost"
                  size="sm"
                  aria-disabled="true"
                  title={t("page.comingSoon")}
                  onClick={(e) => e.preventDefault()}
                >
                  {t("page.learn")}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
