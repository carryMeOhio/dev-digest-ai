/* "Where agents disagree" — deterministic finding groups, shown in both modes. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Toggle } from "@devdigest/ui";
import type { AgentColumn, FindingGroup } from "@devdigest/shared";
import { visibleGroups, waitingCount } from "../../helpers";
import { s } from "../../styles";
import { GroupRow } from "../GroupRow";

export function DisagreeSection({
  groups,
  columns,
}: {
  groups: FindingGroup[];
  columns: AgentColumn[];
}) {
  const t = useTranslations("runs");
  const [onlyConflicts, setOnlyConflicts] = React.useState(false);
  const shown = visibleGroups(groups, onlyConflicts);
  const waiting = waitingCount(columns);

  return (
    <section style={s.disagree}>
      <div style={s.disagreeHead}>
        <h2 style={s.h2}>{t("page.disagree.title")}</h2>
        <label style={s.toggleLabel}>
          <Toggle on={onlyConflicts} onChange={setOnlyConflicts} />
          <span>{t("page.disagree.showOnlyConflicts")}</span>
        </label>
      </div>
      {waiting > 0 && <div style={s.waiting}>{t("page.disagree.waiting", { count: waiting })}</div>}
      {groups.length === 0 ? (
        <div style={s.muted}>{t("page.disagree.noFindings")}</div>
      ) : shown.length === 0 ? (
        <div style={s.muted}>{t("page.disagree.agree")}</div>
      ) : (
        shown.map((g) => <GroupRow key={g.id} group={g} />)
      )}
    </section>
  );
}
