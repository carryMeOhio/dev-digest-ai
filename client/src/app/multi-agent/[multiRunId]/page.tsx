/* Route: /multi-agent/:multiRunId (Multi-agent results). Thin entry — the screen
   lives in _components/MultiAgentResultsView. Suspense is needed because the
   view reads search params (?view, ?trace, ?agent, ?finding). */
"use client";

import React from "react";
import { useParams } from "next/navigation";
import { MultiAgentResultsView } from "./_components/MultiAgentResultsView";

export default function MultiAgentResultsPage() {
  const { multiRunId } = useParams<{ multiRunId: string }>();
  return (
    <React.Suspense fallback={null}>
      <MultiAgentResultsView multiRunId={multiRunId} />
    </React.Suspense>
  );
}
