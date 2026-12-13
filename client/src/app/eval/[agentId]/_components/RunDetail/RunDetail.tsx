/* Per-case results of one run. All model/user text renders as text nodes. */
"use client";

import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { EvalExpectation } from "@devdigest/shared";
import { RunStatus } from "@/components/eval/RunStatus";
import { CostCell } from "@/components/eval/CostCell";
import { useEvalRun } from "@/lib/hooks/eval";
import { s } from "./styles";

const where = (e: Pick<EvalExpectation, "file" | "start_line">) => `${e.file}:${e.start_line}`;

export function RunDetail({ runId, onClose }: { runId: string; onClose: () => void }) {
  const t = useTranslations("eval");
  const run = useEvalRun(runId);

  return (
    <section style={s.wrap} aria-label={t("runDetail.title")}>
      <div style={s.header}>
        <h2 style={s.h2}>{t("runDetail.title")}</h2>
        <Button kind="ghost" size="sm" onClick={onClose}>
          {t("runDetail.close")}
        </Button>
      </div>
      {run.isError && <ErrorState body={t("loadError.message")} onRetry={() => void run.refetch()} />}
      {run.isLoading && <Skeleton height={60} />}
      {run.data?.results.map((r) => (
        <div key={r.case_id} style={s.item}>
          <div style={s.line}>
            <span style={s.name}>{r.case_name}</span>
            <span style={s.muted}>{t(`caseKind.${r.kind}`)}</span>
            <RunStatus status={r.status === "pending" ? "running" : r.status === "error" ? "error" : r.pass ? "pass" : "fail"} />
            <span style={s.muted}>{t("caseRow.expectedGot", { expected: r.expected_count, got: r.got_count })}</span>
            <CostCell cost={r.cost_usd} />
          </div>
          {r.error && <div style={s.muted}>{t("failure.error", { code: r.error })}</div>}
          {r.missed.map((e, i) => (
            <div key={`m${i}`} style={s.muted}>
              {t("failure.missed", { file: e.file, line: e.start_line })}
            </div>
          ))}
          {r.flagged.map((e, i) => (
            <div key={`f${i}`} style={s.muted}>
              {t("failure.flagged", { file: e.file, line: e.start_line })}
            </div>
          ))}
          {r.false_positives.map((f, i) => (
            <div key={`p${i}`} style={s.muted}>
              {`${where(f)} ${f.title}`}
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
