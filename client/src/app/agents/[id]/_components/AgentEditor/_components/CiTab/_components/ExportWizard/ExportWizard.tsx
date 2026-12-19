/* ExportWizard — four-step "Export to CI" dialog: Target, Preview, Configure, Install.
   The kit Modal has no Escape handling, label or focus management, so the hook adds them. */
"use client";

import React from "react";
import { Badge, Button, ExportWizardSteps, Modal } from "@devdigest/ui";
import type { Agent, CiInstallation, CiPostAs, CiTrigger } from "@devdigest/shared";
import type { WizardMode } from "../../useCiTab";
import { ALL_TRIGGERS, GITHUB_DOCS_URL, SECRET_NAME } from "./helpers";
import { LAST_STEP, useExportWizard, type TargetKey } from "./useExportWizard";
import { s } from "./styles";

const TARGETS: readonly TargetKey[] = ["gha", "circle", "jenkins", "cli"];
const TRIGGER_KEY: Record<CiTrigger, string> = {
  opened: "triggerOpened",
  synchronize: "triggerSynchronize",
  reopened: "triggerReopened",
};
const POST_AS: readonly { value: CiPostAs; key: string }[] = [
  { value: "github_review", key: "postAs.githubReview" },
  { value: "pr_comment", key: "postAs.prComment" },
  { value: "none", key: "postAs.none" },
];

export function ExportWizard({
  agent,
  mode,
  installation,
  onClose,
}: {
  agent: Agent;
  mode: WizardMode;
  installation: CiInstallation | null;
  onClose: () => void;
}) {
  const w = useExportWizard(agent, mode === "update" ? installation : null, onClose);
  const { t } = w;
  const labels = (["target", "preview", "configure", "install"] as const).map((k) => t(`steps.${k}`));
  const installing = w.install.isPending;

  const footer = (
    <div style={s.footer}>
      {w.step > 0 && !w.result && (
        <Button kind="ghost" onClick={w.back}>
          {t("back")}
        </Button>
      )}
      {w.step < LAST_STEP && (
        <Button kind="primary" disabled={!w.canContinue} onClick={w.next}>
          {t("continue")}
        </Button>
      )}
      {w.step === LAST_STEP && !w.result && (
        <Button
          kind="primary"
          disabled={installing || !!w.workflowYamlError}
          onClick={w.submit}
        >
          {w.choice === "zip" ? t("downloadZip") : installing ? t("installing") : t("install")}
        </Button>
      )}
      {w.result && (
        <Button kind="primary" onClick={w.requestClose}>
          {t("done")}
        </Button>
      )}
    </div>
  );

  return (
    <Modal
      width={820}
      title={t("title")}
      subtitle={t("subtitle", { agentName: agent.name })}
      onClose={w.requestClose}
      footer={footer}
    >
      <div ref={w.dialogRef} role="dialog" aria-modal="true" aria-label={t("dialogLabel")} tabIndex={-1} style={s.dialog}>
        <ExportWizardSteps step={w.step} labels={labels} />

        {w.step === 0 && (
          <div style={s.stack} role="radiogroup" aria-label={t("steps.target")}>
            {TARGETS.map((k) => (
              <label key={k} style={{ ...s.option, ...(k === "gha" ? {} : s.optionMuted) }}>
                <input type="radio" name="ci-target" checked={w.target === k} onChange={() => w.setTarget(k)} />
                <span>
                  {t(`targets.${k}`)}
                  {k === "gha" ? ` (${t("recommended")})` : ` (${t("comingSoon")})`}
                  <div style={s.sub}>{t(`targets.${k}Desc`)}</div>
                </span>
              </label>
            ))}
            <div style={s.sub}>{t("repoShown", { repo: w.repo })}</div>
            {!w.providerOk && (
              <div style={s.warn} role="alert">
                {t("openRouterOnly")}
              </div>
            )}
          </div>
        )}

        {w.step === 1 && (
          <div style={s.stack}>
            <div style={s.label}>{t("filesToCreate")}</div>
            {w.previewLoading && <div role="status">{t("generating")}</div>}
            {w.previewError && (
              <div role="alert" style={s.warn}>
                {t("previewError", { message: w.previewError })}
                <Button kind="secondary" size="sm" onClick={w.retryPreview}>
                  {t("tryAgain")}
                </Button>
              </div>
            )}
            {w.files.length > 0 && (
              <div style={s.split}>
                <div style={s.fileList}>
                  {w.files.map((f) => (
                    <button
                      key={f.path}
                      type="button"
                      style={{ ...s.fileBtn, ...(w.selected?.path === f.path ? s.fileBtnActive : {}) }}
                      onClick={() => w.selectPath(f.path)}
                    >
                      {f.path}
                      {f.editable && <Badge>{t("editable")}</Badge>}
                    </button>
                  ))}
                </div>
                {w.selected && (
                  <div style={s.stack}>
                    <div style={s.label}>{w.selected.path}</div>
                    {w.selected.editable ? (
                      <textarea
                        aria-label={t("workflowEditLabel")}
                        style={s.viewer}
                        value={w.workflowText}
                        onChange={(e) => w.setEdited(e.target.value)}
                        spellCheck={false}
                      />
                    ) : (
                      <pre aria-label={t("fileViewerLabel", { path: w.selected.path })} style={s.viewer}>
                        {w.selected.contents}
                      </pre>
                    )}
                    {w.selected.editable && w.workflowYamlError && (
                      <div role="alert" style={s.warn}>
                        {t("yamlError", { message: w.workflowYamlError })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {w.step === 2 && (
          <div style={s.stack}>
            <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
              <legend style={s.label}>{t("triggerLabel")}</legend>
              <div style={s.row}>
                {ALL_TRIGGERS.map((tr) => (
                  <label key={tr} style={s.row}>
                    <input type="checkbox" checked={w.triggers.includes(tr)} onChange={() => w.toggle(tr)} />
                    {t(TRIGGER_KEY[tr])}
                  </label>
                ))}
              </div>
            </fieldset>
            {w.triggers.length === 0 && (
              <div role="alert" style={s.warn}>
                {t("triggersRequired")}
              </div>
            )}
            <div role="radiogroup" aria-label={t("postResultsLabel")} style={s.stack}>
              <div style={s.label}>{t("postResultsLabel")}</div>
              {POST_AS.map((o) => (
                <label key={o.value} style={s.row}>
                  <input
                    type="radio"
                    name="ci-post-as"
                    checked={w.postAs === o.value}
                    onChange={() => w.changePostAs(o.value)}
                  />
                  {t(o.key)}
                  {o.value === "github_review" && ` (${t("recommended")})`}
                </label>
              ))}
            </div>
            <div style={s.sub}>{t("regenNote")}</div>
            <div style={s.sub}>{t("blockMergeDesc")}</div>
            {w.previewLoading && <div role="status">{t("generating")}</div>}
            {w.previewError && (
              <div role="alert" style={s.warn}>
                {t("previewError", { message: w.previewError })}
              </div>
            )}
          </div>
        )}

        {w.step === 3 && (
          <div style={s.stack}>
            <div role="radiogroup" aria-label={t("steps.install")} style={s.stack}>
              <label style={s.option}>
                <input type="radio" name="ci-install" checked={w.choice === "pr"} onChange={() => w.setChoice("pr")} />
                <span>
                  {t("installPrOption")} ({t("recommended")})
                  <div style={s.sub}>{t("installCardBody", { repo: w.repo, count: w.files.length })}</div>
                </span>
              </label>
              <label style={s.option}>
                <input type="radio" name="ci-install" checked={w.choice === "zip"} onChange={() => w.setChoice("zip")} />
                <span>
                  {t("installZipOption")}
                  <div style={s.sub}>{t("installZipBody", { count: w.files.length })}</div>
                </span>
              </label>
            </div>
            <div style={s.row}>
              <span style={s.sub}>{t("secretNote2", { key: SECRET_NAME })}</span>
              <Button kind="secondary" size="sm" icon="Copy" onClick={w.copySecret}>
                {t("copySecret")}
              </Button>
              <span role="status">{w.copied ? t("copied") : ""}</span>
              <a href={GITHUB_DOCS_URL} target="_blank" rel="noopener noreferrer">
                {t("docsLink")}
              </a>
            </div>
            {w.install.isError && (
              <div role="alert" style={s.warn}>
                {t("installError", { message: w.install.error?.message ?? "" })}
                <Button kind="secondary" size="sm" onClick={w.submit}>
                  {t("tryAgain")}
                </Button>
              </div>
            )}
            {w.result && (
              <div role="status" style={s.stack}>
                <div>{t("installedBody", { repo: w.repo })}</div>
                {w.result.pr_url?.startsWith("https://github.com/") && (
                  <a href={w.result.pr_url} target="_blank" rel="noopener noreferrer">
                    {t("viewPr")}
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
