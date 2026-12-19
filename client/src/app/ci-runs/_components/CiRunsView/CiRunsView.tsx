/* /ci-runs — agent reviews executed inside CI, newest first, with a manual Refresh. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { CiRunsTable } from "@/components/ci/CiRunsTable";
import { useCiRuns, useRefreshCiRuns } from "@/lib/hooks/ci";

export function CiRunsView() {
  const t = useTranslations("ci");
  const { data, isLoading, isError, refetch } = useCiRuns();
  const refresh = useRefreshCiRuns();

  return (
    <AppShell crumb={[{ label: t("page.crumb") }]}>
      <div style={{ padding: "24px 32px 44px", maxWidth: 1100, margin: "0 auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" }}>{t("runs.title")}</h1>
            <p style={{ fontSize: 14, color: "var(--text-secondary)", marginTop: 4, marginBottom: 20 }}>
              {t("runs.subtitle")}
            </p>
          </div>
          <button type="button" disabled={refresh.isPending} onClick={() => refresh.mutate()}>
            {refresh.isPending ? t("runs.refreshing") : t("runs.refresh")}
          </button>
        </div>

        {refresh.isError && (
          <p role="alert" style={{ color: "var(--danger, #c0392b)", fontSize: 13 }}>
            {t("runs.refreshError", { message: refresh.error?.message ?? "" })}
          </p>
        )}

        {isLoading && <Skeleton height={56} />}
        {isError && (
          <>
            <ErrorState body={t("runs.loadError")} />
            <div style={{ display: "flex", justifyContent: "center" }}>
              <Button kind="secondary" icon="RefreshCw" onClick={() => void refetch()}>
                {t("runs.retry")}
              </Button>
            </div>
          </>
        )}
        {data && data.length === 0 && (
          <EmptyState icon="Activity" title={t("runs.emptyTitle")} body={t("runs.emptyBody")} />
        )}
        {data && data.length > 0 && <CiRunsTable runs={data} showAgent />}
      </div>
    </AppShell>
  );
}
