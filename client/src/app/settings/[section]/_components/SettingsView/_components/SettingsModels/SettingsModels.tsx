"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { FormField, SearchableSelect, Icon, Toggle } from "@devdigest/ui";
import { DEFAULT_PROJECT_CONTEXT_BUDGET, MAX_PROJECT_CONTEXT_BUDGET } from "@devdigest/shared";
import { useSettings, useUpdateSettings } from "@/lib/hooks/settings";
import { useProviderModels } from "@/lib/hooks/agents";
import { toModelOptions } from "@/lib/model-label";
import { FEATURE_MODELS } from "@/lib/feature-models";
import type { FeatureModelChoice, FeatureModelId } from "@/lib/types";
import { SectionTitle } from "../SectionTitle";
import { s } from "./styles";

/**
 * Settings → Feature Models. One picker per system LLM feature; the model list +
 * prices come LIVE from OpenRouter (useProviderModels), and the choice persists
 * to `settings.feature_models`. Each feature falls back to its registry default
 * when unset.
 */
export function SettingsModels() {
  const t = useTranslations("settings");
  const { data: settings } = useSettings();
  const update = useUpdateSettings();
  const { data: models } = useProviderModels("openrouter");

  const chosen = (settings?.feature_models ?? {}) as Partial<Record<FeatureModelId, FeatureModelChoice>>;
  const baseOptions = toModelOptions(models);
  const noModels = models !== undefined && models.length === 0;

  const setModel = (id: FeatureModelId, model: string) =>
    update.mutate({
      feature_models: { ...chosen, [id]: { provider: "openrouter", model } },
    });

  // `GET /settings` returns raw rows, so an absent value means "on".
  const setIntentLayer = (on: boolean) => update.mutate({ intent_layer_enabled: on });

  const storedBudget = settings?.project_context_budget ?? DEFAULT_PROJECT_CONTEXT_BUDGET;
  const [budget, setBudget] = React.useState(String(storedBudget));
  const [budgetError, setBudgetError] = React.useState<string | null>(null);
  React.useEffect(() => {
    setBudget(String(storedBudget));
  }, [storedBudget]);

  const saveBudget = () => {
    const n = Number(budget);
    if (budget.trim() === "" || !Number.isInteger(n) || n < 1 || n > MAX_PROJECT_CONTEXT_BUDGET) {
      setBudgetError(t("models.contextBudgetInvalid"));
      return;
    }
    setBudgetError(null);
    if (n === storedBudget) return;
    update.mutate(
      { project_context_budget: n },
      { onError: () => setBudgetError(t("models.contextBudgetRejected")) },
    );
  };

  return (
    <div style={s.wrap}>
      <SectionTitle title={t("models.title")} body={t("models.body")} />

      {FEATURE_MODELS.map((f) => {
        const current = chosen[f.id]?.model ?? f.defaultModel;
        const isDefault = !chosen[f.id];
        // Ensure the current value is selectable even if it isn't in the live
        // OpenRouter list (e.g. an OpenAI registry default, or an empty list).
        const options = baseOptions.some((o) => (typeof o === "string" ? o : o.value) === current)
          ? baseOptions
          : [current, ...baseOptions];
        return (
          <div key={f.id} style={s.row}>
            <FormField
              label={
                <>
                  {f.label}
                  {isDefault && <span style={s.defaultTag}>{t("models.usingDefault")}</span>}
                </>
              }
              hint={f.description}
            >
              <SearchableSelect
                value={current}
                onChange={(m) => setModel(f.id, m)}
                options={options}
                placeholder={t("models.search")}
              />
            </FormField>
          </div>
        );
      })}

      <label style={s.toggleRow}>
        <span>
          <span style={s.toggleTitle}>{t("models.intentLayer")}</span>
          <span style={s.toggleHint}>{t("models.intentLayerHint")}</span>
        </span>
        <Toggle on={settings?.intent_layer_enabled !== false} onChange={setIntentLayer} />
      </label>

      <div style={s.row}>
        <FormField label={t("models.contextBudget")} hint={t("models.contextBudgetHint")}>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_PROJECT_CONTEXT_BUDGET}
            step={1}
            value={budget}
            aria-label={t("models.contextBudget")}
            aria-invalid={budgetError != null}
            onChange={(e) => setBudget(e.target.value)}
            onBlur={saveBudget}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveBudget();
            }}
            style={s.numberInput}
          />
        </FormField>
        {budgetError && (
          <div role="alert" style={s.inlineError}>
            {budgetError}
          </div>
        )}
      </div>

      <div style={s.note}>
        <Icon.Info size={15} style={s.noteIcon} />
        <span>{noModels ? t("models.noKeyNote") : t("models.liveNote")}</span>
      </div>
    </div>
  );
}
