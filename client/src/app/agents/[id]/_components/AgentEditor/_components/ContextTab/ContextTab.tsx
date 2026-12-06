/* ContextTab — which project-context docs this agent reads, and in what order.
   Docs come from the active repo's tracked Markdown; attachments are per repo. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@devdigest/ui";
import type { Agent } from "@devdigest/shared";
import { DEFAULT_PROJECT_CONTEXT_BUDGET } from "@devdigest/shared";
import { ContextDocsEditor } from "@/components/project-context/ContextDocsEditor";
import { useActiveRepo } from "@/lib/repo-context";
import { useAgentContext, useContextDocs, useSetAgentContext } from "@/lib/hooks/context";
import { useSettings } from "@/lib/hooks/settings";
import { s } from "./styles";

export function ContextTab({ agent }: { agent: Agent }) {
  const t = useTranslations("context");
  const { repoId } = useActiveRepo();
  const docs = useContextDocs(repoId);
  const attachments = useAgentContext(agent.id, repoId);
  const { data: settings } = useSettings();
  const save = useSetAgentContext();

  if (!repoId) return <div style={s.notice}>{t("editor.noRepo")}</div>;
  if (docs.data?.status === "not_cloned") return <div style={s.notice}>{t("editor.notCloned")}</div>;
  if (docs.isError || attachments.isError) return <div style={s.notice}>{t("loadError")}</div>;
  if (!docs.data || !attachments.data) return <Skeleton height={240} />;

  return (
    <ContextDocsEditor
      variant="agent"
      repoId={repoId}
      docs={docs.data}
      attached={attachments.data.paths}
      inherited={attachments.data.inherited}
      budget={settings?.project_context_budget ?? DEFAULT_PROJECT_CONTEXT_BUDGET}
      onSave={(paths) => save.mutateAsync({ ownerId: agent.id, repoId, paths })}
      note={t("tab.agentNote")}
    />
  );
}
