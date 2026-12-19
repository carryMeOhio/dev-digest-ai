/* One disagreement group: file:line + title, then one cell per selected agent. */
"use client";

import { useTranslations } from "next-intl";
import { Icon, SeverityBadge, type Severity } from "@devdigest/ui";
import type { FindingGroup, GroupTake } from "@devdigest/shared";
import { formatFindingLocation } from "@/lib/format";
import { s } from "../../styles";

function TakeCell({ take }: { take: GroupTake }) {
  const t = useTranslations("runs");
  const tp = useTranslations("prReview");
  const states = take.findings.filter((f) => f.triage !== "pending");
  return (
    <div style={s.take}>
      <span style={s.takeName}>{take.agent_name}</span>
      <div style={s.takeBody}>
        {take.column_status !== "done" ? (
          <>
            <Icon.Clock size={13} />
            <span>{t(`page.column.${take.column_status}`)}</span>
          </>
        ) : take.verdict === "did_not_flag" || take.verdict == null ? (
          <>
            <Icon.Check size={13} />
            <span style={s.muted}>{t("page.disagree.didNotFlag")}</span>
          </>
        ) : (
          <>
            <SeverityBadge severity={take.verdict as Severity} compact />
            <span>{take.title}</span>
          </>
        )}
        {states.map((f) => (
          <span key={f.id} style={s.tag}>
            {f.triage === "accepted" ? tp("finding.accepted") : tp("finding.dismissed")}
          </span>
        ))}
      </div>
    </div>
  );
}

export function GroupRow({ group }: { group: FindingGroup }) {
  return (
    <div style={s.group}>
      <div style={s.groupHead}>
        <span style={s.findingLoc}>{formatFindingLocation(group)}</span>
        <span style={s.groupTitle}>{group.title}</span>
      </div>
      <div style={s.takes}>
        {group.takes.map((take) => (
          <TakeCell key={take.run_id} take={take} />
        ))}
      </div>
    </div>
  );
}
