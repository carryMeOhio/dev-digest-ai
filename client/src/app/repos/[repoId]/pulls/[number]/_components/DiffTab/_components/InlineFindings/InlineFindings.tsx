/* InlineFindings — FindingCards rendered under the diff line they anchor to,
   with accept/dismiss wired to the shared finding-action mutation. */
"use client";

import React from "react";
import type { FindingRecord } from "@devdigest/shared";
import { useFindingAction } from "@/lib/hooks/reviews";
import { FindingCard } from "@/components/findings/FindingCard";
import { s } from "./styles";

export function InlineFindings({
  findings,
  prId,
  repoFullName,
  headSha,
}: {
  findings: FindingRecord[];
  prId: string | null;
  repoFullName?: string | null;
  headSha?: string | null;
}) {
  const action = useFindingAction();
  return (
    <div style={s.list}>
      {findings.map((f) => (
        <FindingCard
          key={f.id}
          f={f}
          defaultExpanded
          pending={action.isPending}
          repoFullName={repoFullName}
          headSha={headSha}
          onAction={(act) =>
            action.mutate({ findingId: f.id, action: act, ...(prId ? { prId } : {}) })
          }
        />
      ))}
    </div>
  );
}
