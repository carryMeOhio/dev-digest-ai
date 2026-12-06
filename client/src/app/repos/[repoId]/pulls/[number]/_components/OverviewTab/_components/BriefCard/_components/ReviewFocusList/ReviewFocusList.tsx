"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { BriefFocusItem } from "@devdigest/shared";
import { fileRef, focusHref } from "../../helpers";
import { s } from "./styles";

export function ReviewFocusList({
  items,
  search,
  onOpen,
}: {
  items: BriefFocusItem[];
  search: string;
  onOpen: (file: string, line: number | null) => void;
}) {
  const t = useTranslations("brief.focus");
  if (items.length === 0) return <p style={s.muted}>{t("empty")}</p>;
  return (
    <ol style={s.list}>
      {items.map((it, i) => (
        <li key={`${it.file}:${it.line}:${i}`}>
          <a
            style={s.link}
            href={focusHref(search, it.file, it.line)}
            onClick={(e) => {
              e.preventDefault();
              onOpen(it.file, it.line);
            }}
          >
            {`${fileRef(it.file, it.line)} — ${it.reason}`}
          </a>
        </li>
      ))}
    </ol>
  );
}
