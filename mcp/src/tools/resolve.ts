import type { Agent } from '../api/schemas.js';
import { ToolError } from './tool-errors.js';

/** Case-insensitive match on full_name ("owner/name"). */
export function resolveRepo<T extends { full_name: string }>(repos: readonly T[], input: string): T {
  const want = input.trim().toLowerCase();
  const hit = repos.find((r) => r.full_name.toLowerCase() === want);
  if (!hit) {
    const known = repos.slice(0, 10).map((r) => r.full_name).join(', ');
    throw new ToolError(
      `Repo "${input}" is not added in DevDigest.${known ? ` Known repos: ${known}.` : ''} Add it in the DevDigest UI first.`,
    );
  }
  return hit;
}

export type AgentChoice = { kind: 'all' } | { kind: 'one'; agent: Agent };

/** "all", an agent id, or an agent name (case-insensitive). */
export function resolveAgent(agents: readonly Agent[], input: string): AgentChoice {
  const want = input.trim();
  if (want.toLowerCase() === 'all') return { kind: 'all' };
  const byId = agents.find((a) => a.id === want);
  if (byId) return { kind: 'one', agent: byId };
  const byName = agents.filter((a) => a.name.toLowerCase() === want.toLowerCase());
  if (byName.length === 1) return { kind: 'one', agent: byName[0] as Agent };
  if (byName.length > 1) {
    throw new ToolError(`Agent name "${input}" is ambiguous. Use an id from list_agents.`);
  }
  throw new ToolError(`Unknown agent "${input}". Call list_agents for valid ids and names.`);
}
