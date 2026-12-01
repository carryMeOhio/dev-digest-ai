import { getBlastRadius } from './get-blast-radius.js';
import { getConventions } from './get-conventions.js';
import { getFindings } from './get-findings.js';
import { listAgents } from './list-agents.js';
import { runAgentOnPullRequest } from './run-agent.js';
import type { ToolDef } from './types.js';

export const SERVER_INSTRUCTIONS = [
  'DevDigest local AI PR reviewer; needs the DevDigest API running (./scripts/dev.sh).',
  'Repos are "owner/name" and must already be added in DevDigest.',
  'Review flow: list_agents -> run_agent_on_pull_request -> poll get_findings(run_id) until done.',
  "get_conventions returns a repo's accepted house rules.",
].join('\n');

export const tools: ToolDef[] = [
  listAgents,
  runAgentOnPullRequest,
  getFindings,
  getConventions,
  getBlastRadius,
];
