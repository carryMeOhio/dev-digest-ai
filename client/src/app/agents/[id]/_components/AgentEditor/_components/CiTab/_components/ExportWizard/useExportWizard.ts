/* Orchestration for the Export to CI wizard: step state, preview regeneration,
   workflow edits, install / zip, guarded close and dialog accessibility. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { Agent, CiExport, CiFile, CiInstallation, CiPostAs, CiTrigger } from "@devdigest/shared";
import { useActiveRepo } from "@/lib/repo-context";
import { useInstallCi, usePreviewCi } from "@/lib/hooks/ci";
import {
  DEFAULT_TRIGGERS,
  SECRET_NAME,
  buildZip,
  downloadBytes,
  findWorkflow,
  isDirty,
  toggleTrigger,
  yamlError,
  zipName,
} from "./helpers";

export type TargetKey = "gha" | "circle" | "jenkins" | "cli";
export type InstallChoice = "pr" | "zip";
export const LAST_STEP = 3;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useExportWizard(agent: Agent, installation: CiInstallation | null, onClose: () => void) {
  const t = useTranslations("ci.exportWizard");
  const { activeRepo } = useActiveRepo();
  const repo = activeRepo?.full_name ?? "";
  const preview = usePreviewCi(agent.id);
  const install = useInstallCi(agent.id);

  const [step, setStep] = React.useState(0);
  const [target, setTarget] = React.useState<TargetKey>("gha");
  const [triggers, setTriggers] = React.useState<CiTrigger[]>(
    installation?.triggers?.length ? installation.triggers : [...DEFAULT_TRIGGERS],
  );
  const [postAs, setPostAs] = React.useState<CiPostAs>(installation?.post_as ?? "github_review");
  const [files, setFiles] = React.useState<CiFile[]>([]);
  const [selectedPath, setSelectedPath] = React.useState<string | null>(null);
  const [edited, setEdited] = React.useState<string | null>(null);
  const [previewError, setPreviewError] = React.useState<string | null>(null);
  const [choice, setChoice] = React.useState<InstallChoice>("pr");
  const [result, setResult] = React.useState<CiExport | null>(null);
  const [copied, setCopied] = React.useState(false);
  const seq = React.useRef(0);

  const providerOk = agent.provider === "openrouter";
  const workflow = findWorkflow(files);
  const selected = files.find((f) => f.path === selectedPath) ?? workflow ?? files[0] ?? null;
  const workflowText = edited ?? workflow?.contents ?? "";
  const workflowYamlError = workflow ? yamlError(workflowText) : null;
  const dirty = isDirty(files, edited) && !result;

  const loadPreview = (nextTriggers: CiTrigger[], nextPostAs: CiPostAs) => {
    const mine = ++seq.current;
    setPreviewError(null);
    preview.mutate(
      { repo, target: "gha", post_as: nextPostAs, triggers: nextTriggers },
      {
        onSuccess: (list) => {
          if (mine !== seq.current) return;
          setFiles(list);
          setEdited(null);
          setSelectedPath(null);
        },
        onError: (err) => {
          if (mine === seq.current) setPreviewError(err.message);
        },
      },
    );
  };

  const canContinue =
    step === 0
      ? target === "gha" && providerOk && !!repo
      : step === 1
        ? files.length > 0 && !workflowYamlError && !preview.isPending && !previewError
        : step === 2
          ? triggers.length > 0 && files.length > 0 && !preview.isPending && !previewError
          : false;

  const next = () => {
    if (!canContinue) return;
    if (step === 0) loadPreview(triggers, postAs);
    setStep((x) => Math.min(LAST_STEP, x + 1));
  };
  const back = () => setStep((x) => Math.max(0, x - 1));

  const toggle = (trigger: CiTrigger) => {
    const nextTriggers = toggleTrigger(triggers, trigger);
    setTriggers(nextTriggers);
    if (nextTriggers.length > 0) loadPreview(nextTriggers, postAs);
  };
  const changePostAs = (value: CiPostAs) => {
    setPostAs(value);
    if (triggers.length > 0) loadPreview(triggers, value);
  };

  const submit = () => {
    if (choice === "zip") {
      // Client-side only: no API call (AC-37).
      downloadBytes(buildZip(files, edited), zipName(agent.name));
      return;
    }
    install.mutate(
      {
        repo,
        target: "gha",
        post_as: postAs,
        triggers,
        ...(isDirty(files, edited) ? { workflow: edited as string } : {}),
      },
      { onSuccess: (res) => setResult(res) },
    );
  };

  const copySecret = () => {
    void Promise.resolve(navigator.clipboard?.writeText(SECRET_NAME))
      .then(() => setCopied(true))
      .catch(() => setCopied(false));
  };

  const requestClose = () => {
    if (dirty && !window.confirm(t("discardConfirm"))) return;
    onClose();
  };

  // Dialog accessibility the kit Modal lacks: Escape, Tab trap, focus in / back.
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef(requestClose);
  closeRef.current = requestClose;
  React.useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const root = (): HTMLElement | null =>
      dialogRef.current?.parentElement?.closest<HTMLElement>('[role="dialog"]') ?? dialogRef.current;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const nodes = Array.from(root()?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === dialogRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, []);

  return {
    t,
    repo,
    step,
    target,
    setTarget,
    triggers,
    toggle,
    postAs,
    changePostAs,
    files,
    selected,
    selectPath: setSelectedPath,
    workflowText,
    setEdited,
    workflowYamlError,
    previewLoading: preview.isPending,
    previewError,
    retryPreview: () => loadPreview(triggers, postAs),
    providerOk,
    canContinue,
    next,
    back,
    choice,
    setChoice,
    install,
    result,
    submit,
    copied,
    copySecret,
    requestClose,
    dialogRef,
  };
}
