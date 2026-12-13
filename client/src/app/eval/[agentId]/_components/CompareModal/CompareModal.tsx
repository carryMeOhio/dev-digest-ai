/* Read-only comparison of two completed runs: metric deltas, prompt diff,
   model/provider and skill changes. All strings render as text nodes. */
"use client";

import { useTranslations } from "next-intl";
import { Button, ErrorState, Modal, Skeleton } from "@devdigest/ui";
import { useEscapeClose } from "@/lib/use-escape-close";
import { useEvalCompare } from "@/lib/hooks/eval";
import { compareRows, DIFF_PREFIX } from "./helpers";
import { s } from "./styles";

export function CompareModal({ a, b, onClose }: { a: string; b: string; onClose: () => void }) {
  const t = useTranslations("eval");
  useEscapeClose(onClose);
  const cmp = useEvalCompare(a, b);
  const c = cmp.data;
  const names = (xs: { name: string }[]) => xs.map((x) => x.name).join(", ");

  return (
    <Modal
      width={760}
      title={t("compare.title")}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={onClose}>
            {t("compare.close")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        {cmp.isError && <ErrorState body={t("loadError.message")} onRetry={() => void cmp.refetch()} />}
        {cmp.isLoading && <Skeleton height={120} />}
        {c && (
          <>
            {!c.same_dataset && (
              <div style={s.warn} role="alert">
                {t("compare.differentDataset")}
              </div>
            )}
            <table style={s.table}>
              <tbody>
                {compareRows(c).map((r) => (
                  <tr key={r.key}>
                    <td style={s.td}>{t(`compare.metric.${r.key}`)}</td>
                    <td style={s.td} className="tnum">{`${r.from} → ${r.to}`}</td>
                    <td style={s.td} className="tnum">{r.delta}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {c.model_change && (
              <div style={s.muted}>{t("compare.modelChange", { from: c.model_change.from, to: c.model_change.to })}</div>
            )}
            {c.provider_change && (
              <div style={s.muted}>{t("compare.providerChange", { from: c.provider_change.from, to: c.provider_change.to })}</div>
            )}
            {c.skills.added.length > 0 && <div style={s.muted}>{t("compare.skillsAdded", { names: names(c.skills.added) })}</div>}
            {c.skills.removed.length > 0 && <div style={s.muted}>{t("compare.skillsRemoved", { names: names(c.skills.removed) })}</div>}
            {c.skills.changed.length > 0 && <div style={s.muted}>{t("compare.skillsChanged", { names: names(c.skills.changed) })}</div>}
            <h3 style={s.h3}>{t("compare.promptDiff")}</h3>
            <div style={s.diff}>
              {c.prompt_diff.map((l, i) => (
                <div key={i} style={s.line(l.op)}>
                  {`${DIFF_PREFIX[l.op]} ${l.text}`}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
