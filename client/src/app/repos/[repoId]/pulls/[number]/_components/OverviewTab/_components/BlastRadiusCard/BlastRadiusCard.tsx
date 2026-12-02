"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, SectionLabel, Skeleton } from "@devdigest/ui";
import type { BlastRadiusResponse } from "@devdigest/shared";
import { useBlastRadius } from "@/lib/hooks/blast-radius";
import { useRepoIntelStatus } from "@/lib/hooks/repo-intel";
import { BlastGraph } from "./_components/BlastGraph";
import { BlastTree } from "./_components/BlastTree";
import { indexNotice } from "./helpers";
import { s } from "./styles";

type View = "tree" | "graph";
const VIEWS: View[] = ["tree", "graph"];
const STATS = ["symbols", "callers", "endpoints", "crons"] as const;

interface BlastRadiusCardProps {
  prId: string | null | undefined;
  repoId: string | null | undefined;
  repoFullName: string | null | undefined;
  headSha: string | null | undefined;
}

function BlastBody({
  data,
  view,
  repoFullName,
  headSha,
}: {
  data: BlastRadiusResponse;
  view: View;
  repoFullName: string | null | undefined;
  headSha: string | null | undefined;
}) {
  const t = useTranslations("blast");
  const { blast } = data;
  if (blast.changed_symbols.length === 0) return <p style={s.muted}>{t("noSymbols")}</p>;
  if (blast.downstream.length === 0) {
    return <p style={s.muted}>{t("noDownstream", { count: data.stats.symbols })}</p>;
  }
  return view === "graph" ? (
    <BlastGraph downstream={blast.downstream} />
  ) : (
    <BlastTree blast={blast} repoFullName={repoFullName} headSha={headSha} />
  );
}

/** The PR Overview "Blast radius" card: changed symbols, direct callers, endpoints and crons. */
export function BlastRadiusCard({ prId, repoId, repoFullName, headSha }: BlastRadiusCardProps) {
  const t = useTranslations("blast");
  const [view, setView] = React.useState<View>("tree");
  const { data, isLoading, isError, refetch, isFetching } = useBlastRadius(prId);
  const { data: indexState } = useRepoIntelStatus(repoId);

  const notice = data
    ? indexNotice({ state: indexState, degraded: data.degraded, reason: data.reason })
    : null;

  const right = data ? (
    <div role="group" aria-label={t("viewLabel")} style={s.toggleGroup}>
      {VIEWS.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          style={{ ...s.toggle, ...(view === v ? s.toggleActive : null) }}
          onClick={() => setView(v)}
        >
          {t(`view.${v}`)}
        </button>
      ))}
    </div>
  ) : null;

  return (
    <section aria-label={t("title")}>
      <SectionLabel icon="Workflow" right={right}>
        {t("title")}
      </SectionLabel>
      <div style={s.card}>
        {isLoading ? (
          <>
            <Skeleton height={20} width="60%" />
            <Skeleton height={60} />
          </>
        ) : isError || !data ? (
          <div style={s.errorRow}>
            <p style={s.error}>{t("error")}</p>
            <Button onClick={() => refetch()} loading={isFetching}>
              {t("retry")}
            </Button>
          </div>
        ) : (
          <>
            {notice && (
              <p role="status" style={s.notice}>
                {t(`index.${notice}`)}
              </p>
            )}
            <div style={s.stats}>
              {STATS.map((k) => (
                <div key={k} style={s.stat}>
                  <span className="tnum" style={s.statNum}>
                    {data.stats[k]}
                  </span>
                  <span style={s.statLabel}>{t(`stat.${k}`)}</span>
                </div>
              ))}
            </div>
            <BlastBody data={data} view={view} repoFullName={repoFullName} headSha={headSha} />
            {data.truncated && <p style={s.muted}>{t("truncated", { cap: data.caller_cap })}</p>}
            {data.unattributed_endpoints.length > 0 && (
              <div>
                <div style={s.colTitle}>{t("unattributed")}</div>
                <div style={s.chips}>
                  {data.unattributed_endpoints.map((e) => (
                    <Badge key={e} icon="Globe" mono color="var(--accent-text)" bg="var(--accent-bg)">
                      {e}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
