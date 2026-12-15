/* Route: /eval/:agentId (per-agent eval history). Thin entry — the screen lives
   in _components/AgentEvalView. */
"use client";

import { useParams } from "next/navigation";
import { AgentEvalView } from "./_components/AgentEvalView";

export default function AgentEvalPage() {
  const { agentId } = useParams<{ agentId: string }>();
  return <AgentEvalView agentId={agentId} />;
}
