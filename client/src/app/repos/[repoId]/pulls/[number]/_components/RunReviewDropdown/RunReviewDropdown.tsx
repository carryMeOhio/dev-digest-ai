/* RunReviewDropdown — "Pick agents to run" checkbox picker (SPEC-04).
   1 checked agent → POST /pulls/:id/review {agentId}; 2+ → multi-agent run.
   Hands the resulting runIds up so the parent can stream SSE live status. */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Checkbox, Icon } from "@devdigest/ui";
import { useAgents } from "@/lib/hooks/agents";
import { useRunReview } from "@/lib/hooks/reviews";
import { multiRunActiveId, useAgentEstimates, useStartMultiAgentRun } from "@/lib/hooks/multi-agent";
import { formatEstimateSeconds } from "@/lib/format";
import { POPOVER_WIDTH } from "./constants";
import { initialChecked, startMode } from "./helpers";
import { s } from "./styles";

export function RunReviewDropdown({
  prId,
  size = "sm",
  kind = "primary",
  warnMerged = false,
  onRunStart,
  onRunsStarted,
  onRunSettled,
}: {
  prId: string;
  size?: "sm" | "md" | "lg";
  kind?: "primary" | "secondary";
  /** PR is already merged/closed — dim the trigger and warn, but still allow. */
  warnMerged?: boolean;
  /** Fired the moment a run is kicked off (before it completes). */
  onRunStart?: () => void;
  onRunsStarted?: (runIds: string[]) => void;
  /** Fired when the run request settles (success or error). */
  onRunSettled?: () => void;
}) {
  const t = useTranslations("prReview");
  const tr = useTranslations("runs");
  const router = useRouter();
  const { data: agents } = useAgents();
  const { data: estimates } = useAgentEstimates(prId);
  const runSingle = useRunReview();
  const runMulti = useStartMultiAgentRun(prId);

  const [open, setOpen] = React.useState(false);
  // null = untouched → default to every enabled agent.
  const [picked, setPicked] = React.useState<Set<string> | null>(null);
  const [error, setError] = React.useState<{ message: string; activeId: string | null } | null>(null);
  const [resultsId, setResultsId] = React.useState<string | null>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const h = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const all = agents ?? [];
  const checked = picked ?? initialChecked(all);
  const count = all.filter((a) => checked.has(a.id)).length;
  const mode = startMode(count);
  const pending = runSingle.isPending || runMulti.isPending;
  const meanById = new Map((estimates?.estimates ?? []).map((e) => [e.agent_id, e.mean_duration_ms]));

  const toggle = (id: string, on: boolean) => {
    const next = new Set(checked);
    if (on) next.add(id);
    else next.delete(id);
    setPicked(next);
  };

  const start = async () => {
    const ids = all.filter((a) => checked.has(a.id)).map((a) => a.id);
    if (mode === "none") return;
    setError(null);
    setResultsId(null);
    onRunStart?.();
    try {
      if (mode === "single") {
        const res = await runSingle.mutateAsync({ prId, agentId: ids[0] });
        onRunsStarted?.(res.runs.map((r) => r.run_id));
      } else {
        const res = await runMulti.mutateAsync(ids);
        onRunsStarted?.(res.columns.map((c) => c.run_id));
        setResultsId(res.id);
      }
    } catch (err) {
      const activeId = multiRunActiveId(err);
      setError({
        message: activeId ? tr("page.alreadyRunning") : err instanceof Error ? err.message : String(err),
        activeId,
      });
    } finally {
      onRunSettled?.();
    }
  };

  return (
    <div ref={rootRef} style={s.root}>
      <span
        title={warnMerged ? t("runReview.mergedTooltip") : undefined}
        style={warnMerged ? { opacity: 0.6 } : undefined}
      >
        <Button
          kind={kind}
          size={size}
          iconRight="ChevronDown"
          icon="Sparkles"
          loading={pending}
          onClick={() => setOpen((o) => !o)}
        >
          {pending ? t("runReview.running") : t("runReview.runReview")}
        </Button>
      </span>
      {open && (
        <div style={{ ...s.popover, width: POPOVER_WIDTH }}>
          {warnMerged && (
            <div style={s.warning}>
              <Icon.AlertTriangle size={13} style={{ color: "var(--warn)", flexShrink: 0 }} />
              <span>{t("runReview.mergedWarning")}</span>
            </div>
          )}
          {all.length === 0 ? (
            <Link href="/agents" style={s.link}>
              {t("runReview.noAgents")}
            </Link>
          ) : (
            <>
              <div style={s.headerRow}>
                <span>{t("runReview.pickAgents")}</span>
                <Button kind="ghost" size="sm" onClick={() => setPicked(new Set())}>
                  {t("runReview.clear")}
                </Button>
              </div>
              <div style={s.list}>
                {all.map((a) => {
                  const mean = meanById.get(a.id) ?? null;
                  const est = mean == null ? "—" : `~${formatEstimateSeconds(mean)}`;
                  const label = `${a.name} · ${est}${a.enabled ? "" : ` · ${t("runReview.disabled")}`}`;
                  return (
                    <Checkbox
                      key={a.id}
                      checked={checked.has(a.id)}
                      onChange={(v) => toggle(a.id, v)}
                      label={label}
                    />
                  );
                })}
              </div>
            </>
          )}
          {error && (
            <div role="alert" style={s.error}>
              {error.message}{" "}
              {error.activeId && (
                <Link href={`/multi-agent/${error.activeId}`} style={s.link}>
                  {tr("page.viewIt")}
                </Link>
              )}
            </div>
          )}
          {resultsId && (
            <Link href={`/multi-agent/${resultsId}`} style={s.link}>
              {t("runReview.openResults")}
            </Link>
          )}
          <div style={s.footer}>
            {all.length > 0 && (
              <Button kind="primary" size="sm" disabled={mode === "none" || pending} onClick={start}>
                {mode === "multi" ? t("runReview.runMulti", { count }) : t("runReview.runReview")}
              </Button>
            )}
            <Button
              kind="ghost"
              size="sm"
              icon="Settings"
              onClick={() => router.push(`/multi-agent?pr=${prId}`)}
            >
              {t("runReview.configureAgents")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
