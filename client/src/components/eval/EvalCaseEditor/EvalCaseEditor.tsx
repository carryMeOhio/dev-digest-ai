/* EvalCaseEditor — create / edit one eval case. All user and PR text renders
   as plain text nodes (NFR-4). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, FormField, Modal, SelectInput, Tabs, Textarea, TextInput, Toggle } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { useEvalCaseEditor } from "./useEvalCaseEditor";
import { s } from "./styles";

export function EvalCaseEditor({
  agentId,
  evalCase,
  runDisabled,
  onClose,
}: {
  agentId: string;
  /** null = create a manual case. */
  evalCase: EvalCase | null;
  /** True while another run is in flight (AC-39). */
  runDisabled?: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const ed = useEvalCaseEditor({ agentId, evalCase, onClose });
  const meta = evalCase?.input_meta ?? null;
  const tabs = [
    { key: "diff", label: t("caseEditor.tabs.diff") },
    { key: "files", label: t("caseEditor.tabs.files") },
    { key: "meta", label: t("caseEditor.tabs.prMeta") },
  ];
  const lastResult = evalCase?.latest_result ?? null;

  return (
    <Modal
      width={760}
      title={evalCase ? t("caseEditor.caseTitle", { name: evalCase.name }) : t("caseEditor.newCase")}
      onClose={ed.requestClose}
      footer={
        <div style={s.footer}>
          {evalCase && (
            <Button
              kind="secondary"
              icon="Play"
              disabled={runDisabled || ed.running || evalCase.status === "draft"}
              onClick={ed.runCase}
            >
              {ed.running ? t("caseEditor.running") : t("caseEditor.runCase")}
            </Button>
          )}
          <label style={s.toggleLabel}>
            <span>{t("caseEditor.runOnSave")}</span>
            <Toggle on={ed.runOnSave} onChange={ed.setRunOnSave} />
          </label>
          <span style={s.footerSpacer} />
          <Button kind="ghost" onClick={ed.requestClose}>
            {t("confirm.cancel")}
          </Button>
          <Button kind="primary" disabled={!ed.canSave} onClick={ed.save}>
            {ed.saving ? t("caseEditor.saving") : t("caseEditor.save")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        {ed.banner && (
          <div style={s.banner(ed.banner)}>
            {ed.banner === "draft" && t("caseEditor.draftBanner")}
            {ed.banner === "never_run" && t("caseEditor.neverRun")}
            {ed.banner === "passed" && t("caseEditor.lastRunPassed")}
            {ed.banner === "failed" && t("caseEditor.lastRunFailed")}
            {ed.banner === "error" && t("caseEditor.lastRunError", { error: lastResult?.error ?? "" })}
          </div>
        )}
        {evalCase && !evalCase.source_finding_id && evalCase.input_meta && (
          <div style={s.note}>{t("caseEditor.sourceDeleted")}</div>
        )}

        <FormField label={t("caseEditor.nameLabel")} required>
          <TextInput
            value={ed.form.name}
            placeholder={t("caseEditor.namePlaceholder")}
            aria-label={t("caseEditor.nameLabel")}
            onChange={(v) => ed.set({ name: v })}
          />
        </FormField>

        <FormField label={t("caseEditor.kindLabel")}>
          <SelectInput
            mono={false}
            value={ed.form.kind}
            options={[
              { value: "must_find", label: t("caseKind.must_find") },
              { value: "must_not_flag", label: t("caseKind.must_not_flag") },
            ]}
            onChange={(v) => ed.set({ kind: v })}
          />
        </FormField>

        <div>
          <div style={s.note}>{t("caseEditor.inputLabel")}</div>
          <Tabs tabs={tabs} value={ed.inputTab} onChange={ed.setInputTab} pad="0" />
          <div style={{ paddingTop: 12 }}>
            {ed.inputTab === "diff" &&
              (evalCase ? (
                <pre className="mono" style={s.pre}>
                  {evalCase.input_diff}
                </pre>
              ) : (
                <Textarea
                  mono
                  rows={10}
                  value={ed.form.diff}
                  placeholder={t("caseEditor.diffPlaceholder")}
                  onChange={(v) => ed.set({ diff: v })}
                />
              ))}
            {ed.inputTab === "files" &&
              ((evalCase?.input_files.length ?? 0) > 0 ? (
                <ul className="mono" style={s.list}>
                  {evalCase?.input_files.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              ) : (
                <div style={s.note}>{t("caseEditor.filesEmpty")}</div>
              ))}
            {ed.inputTab === "meta" &&
              (meta ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={s.metaRow}>
                    <span style={s.metaKey}>{t("caseEditor.metaRepo")}</span>
                    <span>{meta.repo}</span>
                  </div>
                  <div style={s.metaRow}>
                    <span style={s.metaKey}>{t("caseEditor.metaPr")}</span>
                    <span>#{meta.pr_number}</span>
                  </div>
                  <div style={s.metaRow}>
                    <span style={s.metaKey}>{t("caseEditor.metaTitle")}</span>
                    <span>{meta.title}</span>
                  </div>
                  <div style={s.metaRow}>
                    <span style={s.metaKey}>{t("caseEditor.metaSha")}</span>
                    <span className="mono">{meta.head_sha}</span>
                  </div>
                </div>
              ) : (
                <div style={s.note}>{t("caseEditor.metaNone")}</div>
              ))}
          </div>
        </div>

        <FormField
          label={t("caseEditor.expectedOutput")}
          right={
            <div style={s.jsonHead}>
              {ed.validation.ok ? (
                <span style={s.jsonBadge(true)}>{t("caseEditor.validJson")}</span>
              ) : (
                <span style={s.jsonBadge(false)} role="alert">
                  {ed.validation.error}
                </span>
              )}
              <Button kind="ghost" size="sm" icon="Plus" onClick={ed.addSkeleton}>
                {t("caseEditor.skeleton")}
              </Button>
            </div>
          }
        >
          <Textarea
            mono
            rows={10}
            value={ed.form.expectations}
            onChange={(v) => ed.set({ expectations: v })}
          />
        </FormField>

        <FormField label={t("caseEditor.notesLabel")}>
          <Textarea rows={3} value={ed.form.notes} onChange={(v) => ed.set({ notes: v })} />
        </FormField>

        {ed.saveError && (
          <div style={s.error} role="alert">
            {ed.saveError}
          </div>
        )}
      </div>
    </Modal>
  );
}
