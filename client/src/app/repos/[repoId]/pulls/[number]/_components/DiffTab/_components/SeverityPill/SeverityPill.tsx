/* SeverityPill — lowercase severity label in the shared SEV colours. */
import React from "react";
import { useTranslations } from "next-intl";
import { SEV, type Severity } from "@devdigest/ui";
import { s } from "./styles";

export function SeverityPill({ severity }: { severity: Severity }) {
  const t = useTranslations("prReview");
  const meta = SEV[severity];
  const label = meta.label.toLowerCase();
  return (
    <span style={s.pill(meta.c, meta.bg)} aria-label={t("smartDiff.summaryPill", { severity: label })}>
      {label}
    </span>
  );
}
