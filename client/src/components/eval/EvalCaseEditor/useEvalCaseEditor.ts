/* Orchestration for the eval case editor: form state, validation, save, run. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalCase, EvalCaseKind } from "@devdigest/shared";
import {
  useCreateEvalCase,
  useStartEvalRun,
  useUpdateEvalCase,
} from "@/lib/hooks/eval";
import { useEscapeClose } from "@/lib/use-escape-close";
import {
  appendSkeleton,
  formatExpectations,
  isFormDirty,
  lastResultBanner,
  validateExpectations,
  type EditorForm,
} from "./helpers";

export function useEvalCaseEditor({
  agentId,
  evalCase,
  onClose,
}: {
  agentId: string;
  evalCase: EvalCase | null;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const initial = React.useMemo<EditorForm>(
    () => ({
      name: evalCase?.name ?? "",
      kind: evalCase?.kind ?? "must_find",
      diff: evalCase?.input_diff ?? "",
      expectations: formatExpectations(evalCase?.expectations ?? []),
      notes: evalCase?.notes ?? "",
    }),
    [evalCase],
  );
  const [form, setForm] = React.useState<EditorForm>(initial);
  const [inputTab, setInputTab] = React.useState("diff");
  const [runOnSave, setRunOnSave] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);

  const create = useCreateEvalCase(agentId);
  const update = useUpdateEvalCase();
  const start = useStartEvalRun(agentId);

  const validation = React.useMemo(() => validateExpectations(form.expectations), [form.expectations]);
  const dirty = isFormDirty(form, initial);
  const nameOk = form.name.trim().length > 0;
  const diffOk = form.diff.trim().length > 0;
  const saving = create.isPending || update.isPending;
  const canSave = validation.ok && nameOk && diffOk && !saving;

  const requestClose = React.useCallback(() => {
    if (dirty && !window.confirm(t("caseEditor.discardConfirm"))) return;
    onClose();
  }, [dirty, onClose, t]);
  useEscapeClose(requestClose);

  const set = (patch: Partial<EditorForm>) => setForm((f) => ({ ...f, ...patch }));

  const save = () => {
    if (!validation.ok || !canSave) return;
    setSaveError(null);
    const body = {
      name: form.name.trim(),
      kind: form.kind as EvalCaseKind,
      input_diff: form.diff,
      expectations: validation.value,
      notes: form.notes.trim() ? form.notes : null,
    };
    const onSuccess = (saved: EvalCase) => {
      if (runOnSave && saved.status === "confirmed") start.mutate({ case_ids: [saved.id] });
      onClose();
    };
    const onError = (e: Error) =>
      setSaveError(t("caseEditor.saveError", { message: e.message }));
    if (evalCase) update.mutate({ id: evalCase.id, body }, { onSuccess, onError });
    else create.mutate(body, { onSuccess, onError });
  };

  const runCase = () => {
    if (evalCase) start.mutate({ case_ids: [evalCase.id] });
  };

  return {
    form,
    set,
    inputTab,
    setInputTab,
    runOnSave,
    setRunOnSave,
    saveError,
    validation,
    canSave,
    saving,
    running: start.isPending,
    banner: evalCase ? lastResultBanner(evalCase) : null,
    addSkeleton: () => set({ expectations: appendSkeleton(form.expectations) }),
    requestClose,
    save,
    runCase,
  };
}
