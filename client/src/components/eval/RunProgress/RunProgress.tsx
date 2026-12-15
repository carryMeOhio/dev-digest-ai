"use client";

import { useTranslations } from "next-intl";

/** "3 / 20" progress for a running eval run. */
export function RunProgress({ done, total }: { done: number; total: number }) {
  const t = useTranslations("eval");
  return (
    <span className="tnum" aria-label={t("progress.label", { done, total })}>
      {done} / {total}
    </span>
  );
}
