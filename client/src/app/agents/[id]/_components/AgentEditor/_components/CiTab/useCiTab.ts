/* Orchestration for the agent's CI tab: tab data, active repo, Fail CI on
   saving (with revert on failure) and the export wizard's open state. */
"use client";

import React from "react";
import type { Agent, CiFailOn } from "@devdigest/shared";
import { useActiveRepo } from "@/lib/repo-context";
import { useCiTab as useCiTabData } from "@/lib/hooks/ci";
import { useUpdateAgent } from "@/lib/hooks/agents";

export type WizardMode = "add" | "update";

export function useCiTabState(agent: Agent) {
  const { activeRepo } = useActiveRepo();
  const data = useCiTabData(agent.id);
  const update = useUpdateAgent();
  const [wizard, setWizard] = React.useState<WizardMode | null>(null);
  const [pendingFailOn, setPendingFailOn] = React.useState<CiFailOn | null>(null);
  const [failOnError, setFailOnError] = React.useState<string | null>(null);

  const installations = data.data?.installations ?? [];
  const activeCount = installations.filter((i) => i.status === "active").length;
  const repoName = activeRepo?.full_name ?? null;
  const activeInstallation = installations.find((i) => i.repo === repoName) ?? null;

  const setFailOn = (value: CiFailOn) => {
    setFailOnError(null);
    setPendingFailOn(value);
    update.mutate(
      { id: agent.id, patch: { ci_fail_on: value } },
      {
        onSuccess: () => setPendingFailOn(null),
        onError: (err) => {
          // Revert to the stored value and surface the failure.
          setPendingFailOn(null);
          setFailOnError(err.message);
        },
      },
    );
  };

  return {
    data,
    installations,
    activeCount,
    repoName,
    activeInstallation,
    wizard,
    openWizard: (mode: WizardMode) => setWizard(mode),
    closeWizard: () => setWizard(null),
    failOn: pendingFailOn ?? agent.ci_fail_on,
    failOnError,
    setFailOn,
  };
}
