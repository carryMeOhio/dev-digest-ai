/* ProjectContextView — /repos/:repoId/context. Lists the repo's tracked
   Markdown docs, previews one, and lets the user attach it to agents/skills.
   Read-only: there is no editing or uploading of files here (AC-16). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { CategoryChip } from "@/components/project-context/CategoryChip";
import { DocPreview } from "@/components/project-context/DocPreview";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { useToast } from "@/lib/toast";
import { useContextDocContent, useContextDocs, useRescanContext } from "@/lib/hooks/context";
import { AttachToMenu } from "../AttachToMenu";
import { relativeTime } from "./helpers";
import { s } from "./styles";

export function ProjectContextView({ repoId }: { repoId: string }) {
  const t = useTranslations("context");
  const toast = useToast();
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);

  const { data, isLoading, isError, refetch } = useContextDocs(repoId);
  const rescan = useRescanContext(repoId);
  const [selected, setSelected] = React.useState<string | null>(null);

  const crumb = [{ label: t("crumbLab") }, { label: t("title") }];

  const selectedDoc = data?.docs.find((d) => d.path === selected) ?? null;
  const usable = selectedDoc?.status === "ok";
  const content = useContextDocContent(repoId, usable ? selected : null);

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  const repoLabel = activeRepo?.full_name ?? t("repoFallback");
  const refresh = () =>
    rescan.mutate(undefined, { onError: () => toast.error(t("loadError")) });

  let body: React.ReactNode;
  if (isLoading) {
    body = (
      <>
        <Skeleton height={44} />
        <Skeleton height={44} />
        <Skeleton height={44} />
      </>
    );
  } else if (isError || !data) {
    body = <ErrorState body={t("loadError")} onRetry={() => void refetch()} />;
  } else if (data.status === "not_cloned") {
    body = <EmptyState icon="FileText" title={t("notCloned.title")} body={t("notCloned.body")} />;
  } else if (data.docs.length === 0) {
    body = <EmptyState icon="FileText" title={t("empty.title")} body={t("empty.body")} />;
  } else {
    body = (
      <>
        {data.truncated && <div style={s.notice}>{t("truncated", { cap: data.cap })}</div>}
        <div style={s.split}>
          <div style={s.list} role="group" aria-label={t("list.label")}>
            {data.docs.map((doc) => (
              <button
                key={doc.path}
                type="button"
                onClick={() => setSelected(doc.path)}
                aria-current={doc.path === selected ? "true" : undefined}
                style={s.row(doc.path === selected)}
              >
                <span style={s.rowText}>
                  <div style={s.name}>{doc.name}</div>
                  {doc.dir && <div style={s.dir}>{doc.dir}</div>}
                </span>
                <CategoryChip category={doc.category} />
                {doc.status === "too_large" && <Badge color="var(--warn)">{t("badge.tooLarge")}</Badge>}
                {doc.status === "unreadable" && <Badge color="var(--warn)">{t("badge.unreadable")}</Badge>}
                {doc.status === "ok" && doc.tokens != null && (
                  <span style={s.meta}>{t("list.tokens", { tokens: doc.tokens })}</span>
                )}
              </button>
            ))}
          </div>

          <div>
            {!selectedDoc && <div style={s.notice}>{t("selectPrompt")}</div>}
            {selectedDoc && !usable && (
              <div style={s.notice}>
                <div style={s.path}>{selectedDoc.path}</div>
                {selectedDoc.status === "too_large" ? t("notice.tooLarge") : t("notice.unreadable")}
              </div>
            )}
            {selectedDoc && usable && (
              <DocPreview
                repoId={repoId}
                path={selectedDoc.path}
                header={
                  <div style={s.previewHeaderRow}>
                    <span style={s.path}>{selectedDoc.path}</span>
                    <span style={s.spacer} />
                    <span style={s.usedBy}>{t("usedBy", { count: selectedDoc.used_by })}</span>
                    <AttachToMenu
                      repoId={repoId}
                      path={selectedDoc.path}
                      attachedAgentIds={content.data?.attached_agent_ids ?? []}
                      attachedSkillIds={content.data?.attached_skill_ids ?? []}
                    />
                  </div>
                }
              />
            )}
          </div>
        </div>
        <div style={s.footer}>
          {t("footer", { count: data.docs.length, when: relativeTime(data.scanned_at) })}
        </div>
      </>
    );
  }

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <div style={s.header}>
          <div style={s.headerText}>
            <h1 style={s.h1}>{t("title")}</h1>
            <p style={s.subtitle}>{t("subtitle", { repo: repoLabel })}</p>
          </div>
          <Button kind="secondary" icon="RefreshCw" onClick={refresh} disabled={rescan.isPending} loading={rescan.isPending}>
            {rescan.isPending ? t("refreshing") : t("refresh")}
          </Button>
        </div>
        {body}
      </div>
    </AppShell>
  );
}
