/* DocPreview — read-only Markdown preview of one repo doc. The text is
   repo-controlled, so it goes through the safe Markdown primitive only. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Markdown, Skeleton } from "@devdigest/ui";
import { useContextDocContent } from "@/lib/hooks/context";
import { s } from "../styles";

export function DocPreview({
  repoId,
  path,
  header,
}: {
  repoId: string;
  path: string;
  /** Slot rendered above the body (path, used-by, actions...). */
  header?: React.ReactNode;
}) {
  const t = useTranslations("context");
  const { data, isLoading, isError } = useContextDocContent(repoId, path);

  return (
    <section style={s.preview} aria-label={path}>
      {header}
      {isLoading && <Skeleton height={80} />}
      {isError && <p role="alert">{t("preview.error")}</p>}
      {data && <Markdown>{data.content}</Markdown>}
    </section>
  );
}
