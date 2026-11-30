/* OrderToggle — Smart order / Original order switch for the Files changed tab. */
import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { DiffOrder } from "../../types";
import { s } from "./styles";

export function OrderToggle({
  order,
  onChange,
  disabled,
}: {
  order: DiffOrder;
  onChange: (order: DiffOrder) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("prReview");
  return (
    <div role="group" aria-label={t("smartDiff.orderToggleLabel")} style={s.group}>
      <Button
        kind="ghost"
        size="sm"
        active={order === "smart"}
        aria-pressed={order === "smart"}
        disabled={disabled}
        onClick={() => onChange("smart")}
      >
        {t("smartDiff.smartOrder")}
      </Button>
      <Button
        kind="ghost"
        size="sm"
        active={order === "original"}
        aria-pressed={order === "original"}
        disabled={disabled}
        onClick={() => onChange("original")}
      >
        {t("smartDiff.originalOrder")}
      </Button>
    </div>
  );
}
