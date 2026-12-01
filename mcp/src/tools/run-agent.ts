import { z } from 'zod';
import { AgentList, AnyJson, PullLookup, ReviewRunResponse } from '../api/schemas.js';
import { capText } from './format.js';
import { resolveAgent } from './resolve.js';
import { guard, mapCode } from './tool-errors.js';
import { defineTool } from './types.js';

export const runAgentOnPullRequest = defineTool({
  name: 'run_agent_on_pull_request',
  description:
    'Start a DevDigest AI review of a GitHub PR. Returns run_ids immediately; the review runs in the background (~1 min), so poll get_findings. Spends LLM tokens.',
  shape: {
    repo: z.string().describe('GitHub repo as "owner/name"'),
    pr_number: z.number().int().positive(),
    agent: z.string().describe('Agent id, name, or "all"'),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  handler: ({ repo, pr_number, agent }, { api }) =>
    guard(async () => {
      const agents = await api.get('/agents', AgentList);
      const choice = resolveAgent(agents, agent);

      const pr = await api
        .get('/pulls/lookup', PullLookup, { repo, number: pr_number })
        .catch((err: unknown) =>
          mapCode(err, {
            repo_not_found: `Repo "${repo}" is not added in DevDigest. Add it in the DevDigest UI first.`,
            pr_not_found: `PR #${pr_number} not found in ${repo}. Check the number.`,
          }),
        );

      // Fetching the detail makes the API persist pr_files before the review reads them.
      await api.get(`/pulls/${pr.pr_id}`, AnyJson);

      const body = choice.kind === 'all' ? { all: true } : { agentId: choice.agent.id };
      const res = await api.post(`/pulls/${pr.pr_id}/review`, body, ReviewRunResponse);

      const runs = res.runs.map((r) => `${r.run_id} · ${r.agent_name}`);
      return {
        text: capText(
          `Started ${res.runs.length} run(s) on ${pr.repo}#${pr.number} (${pr.title}):\n${runs.join('\n')}\nPoll get_findings(run_id) every ~30s.`,
        ),
      };
    }),
});
