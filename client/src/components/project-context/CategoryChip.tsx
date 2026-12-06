"use client";

import { useTranslations } from "next-intl";
import type { ContextDocCategory } from "@devdigest/shared";
import { s } from "./styles";

/** Text category chip. Never colour-only (NFR-8). */
export function CategoryChip({ category }: { category: ContextDocCategory }) {
  const t = useTranslations("context");
  return <span style={s.chip}>{t(`category.${category}`)}</span>;
}
