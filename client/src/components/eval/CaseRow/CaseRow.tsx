"use client";

import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { caseState, failureText } from "../helpers";
import { s } from "./styles";

/** One eval case in the agent's case list. All strings render as text nodes. */
export function CaseRow({
  c,
  disabled,
  onRun,
  onEdit,
  onDelete,
}: {
  c: EvalCase;
  disabled?: boolean;
  onRun: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("eval");
  const state = caseState(c);
  const latest = c.latest_result;
  const first = c.expectations[0];
  const failure = state === "failed" ? failureText(latest?.first_failure) : null;
  return (
    <div style={s.row} data-case-id={c.id}>
      <div style={s.main}>
        <div style={s.titleRow}>
          <span style={s.name}>{c.name}</span>
          <span style={s.kind}>{t(`caseKind.${c.kind}`)}</span>
          <span style={s.state(state)}>{t(`caseState.${state}`)}</span>
        </div>
        <div style={s.meta}>
          {latest && (
            <span>{t("caseRow.expectedGot", { expected: latest.expected_count, got: latest.got_count })} · </span>
          )}
          <span>{first ? `${first.severity ?? "—"} · ${first.category ?? "—"}` : t("caseRow.emptyExpectations")}</span>
        </div>
        {failure && <div style={s.failure}>{t(failure.key, failure.params)}</div>}
      </div>
      <div style={s.actions}>
        <Button kind="secondary" size="sm" icon="Play" disabled={disabled || c.status === "draft"} onClick={onRun}>
          {t("caseRow.run")}
        </Button>
        <Button kind="ghost" size="sm" icon="Edit" disabled={disabled} onClick={onEdit}>
          {t("caseRow.edit")}
        </Button>
        <Button kind="ghost" size="sm" icon="Trash" disabled={disabled} onClick={onDelete}>
          {t("caseRow.delete")}
        </Button>
      </div>
    </div>
  );
}
