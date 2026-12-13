"use client";

import { useTranslations } from "next-intl";
import { formatCost } from "@/lib/format";

/** Cost in USD; unknown (null) renders an em-dash with an accessible name. */
export function CostCell({ cost }: { cost: number | null | undefined }) {
  const t = useTranslations("eval");
  if (cost == null) return <span aria-label={t("costUnknown")}>—</span>;
  return <span className="tnum">{formatCost(cost)}</span>;
}
