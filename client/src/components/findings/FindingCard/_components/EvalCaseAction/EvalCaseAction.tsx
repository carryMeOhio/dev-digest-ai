"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { conflictDetails, useCreateEvalCaseFromFinding } from "@/lib/hooks/eval";

const hint = { fontSize: 12, color: "var(--text-muted)" } as const;
const err = { fontSize: 12, color: "var(--crit)" } as const;

/** "Turn into eval case" action for a triaged finding. Feedback is inline (no modal). */
export function EvalCaseAction({ finding }: { finding: FindingRecord }) {
  const t = useTranslations("eval");
  const create = useCreateEvalCaseFromFinding();
  const accepted = !!finding.accepted_at;
  const triaged = accepted || !!finding.dismissed_at;

  if (create.isSuccess) {
    return (
      <span style={hint}>
        {accepted ? t("fromFinding.savedAccepted") : t("fromFinding.savedDraft")}{" "}
        <Link href={`/agents/${create.data.owner_id}?tab=evals`}>{t("fromFinding.openEvals")}</Link>
      </span>
    );
  }

  const details = create.isError ? conflictDetails(create.error) : null;
  if (details) {
    return (
      <span style={hint}>
        {t("fromFinding.exists")}{" "}
        <Link href={`/agents/${details.agent_id}?tab=evals&case=${details.case_id}`}>
          {t("fromFinding.viewCase")}
        </Link>
      </span>
    );
  }

  return (
    <>
      <Button
        kind="ghost"
        size="sm"
        icon="Target"
        disabled={!triaged || create.isPending}
        onClick={() => create.mutate(finding.id)}
      >
        {t("fromFinding.action")}
      </Button>
      {!triaged && <span style={hint}>{t("fromFinding.acceptFirst")}</span>}
      {create.isError && (
        <span style={err}>{t("fromFinding.error", { message: create.error.message })}</span>
      )}
    </>
  );
}
