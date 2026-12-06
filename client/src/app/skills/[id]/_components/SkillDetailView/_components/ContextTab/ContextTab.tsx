/* ContextTab — the project-context docs this skill brings along. Any agent
   using the skill inherits them. Attachments are per repo. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { DEFAULT_PROJECT_CONTEXT_BUDGET } from "@devdigest/shared";
import { ContextDocsEditor } from "@/components/project-context/ContextDocsEditor";
import { useActiveRepo } from "@/lib/repo-context";
import { useContextDocs, useSetSkillContext, useSkillContext } from "@/lib/hooks/context";
import { useSettings } from "@/lib/hooks/settings";
import { s } from "./styles";

export function ContextTab({ skill }: { skill: Skill }) {
  const t = useTranslations("context");
  const { repoId } = useActiveRepo();
  const docs = useContextDocs(repoId);
  const attachments = useSkillContext(skill.id, repoId);
  const { data: settings } = useSettings();
  const save = useSetSkillContext();

  if (!repoId) return <div style={s.notice}>{t("editor.noRepo")}</div>;
  if (docs.data?.status === "not_cloned") return <div style={s.notice}>{t("editor.notCloned")}</div>;
  if (docs.isError || attachments.isError) return <div style={s.notice}>{t("loadError")}</div>;
  if (!docs.data || !attachments.data) return <Skeleton height={240} />;

  const paths = attachments.data.paths;
  return (
    <ContextDocsEditor
      variant="skill"
      repoId={repoId}
      docs={docs.data}
      attached={paths}
      inherited={[]}
      budget={settings?.project_context_budget ?? DEFAULT_PROJECT_CONTEXT_BUDGET}
      onSave={(next) => save.mutateAsync({ ownerId: skill.id, repoId, paths: next })}
      title={t("tab.skillTitle")}
      note={t("tab.skillNote")}
      footer={
        <div>
          <div style={s.label}>{t("tab.serializesAs")}</div>
          <pre className="mono" style={s.pre}>
            {paths.length === 0 ? t("tab.serializesEmpty") : `## Project context\n${paths.join("\n")}`}
          </pre>
        </div>
      }
    />
  );
}
