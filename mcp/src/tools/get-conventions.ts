import { z } from 'zod';
import { ConventionList, RepoList } from '../api/schemas.js';
import { capText, truncate } from './format.js';
import { resolveRepo } from './resolve.js';
import { guard } from './tool-errors.js';
import { defineTool, READ_ONLY } from './types.js';

export const getConventions = defineTool({
  name: 'get_conventions',
  description:
    "List a repo's house rules (coding conventions) extracted by DevDigest. Accepted rules only unless include_pending is true.",
  shape: {
    repo: z.string().describe('GitHub repo as "owner/name"'),
    include_pending: z.boolean().default(false),
    limit: z.number().int().min(1).max(100).default(30),
  },
  annotations: READ_ONLY,
  handler: ({ repo, include_pending, limit }, { api }) =>
    guard(async () => {
      const repos = await api.get('/repos', RepoList);
      const target = resolveRepo(repos, repo);
      const all = await api.get(`/repos/${target.id}/conventions`, ConventionList);

      const accepted = all.filter((c) => c.accepted);
      const pendingCount = all.length - accepted.length;
      const pool = include_pending ? all : accepted;

      if (pool.length === 0) {
        const hint = !include_pending && pendingCount > 0 ? ` ${pendingCount} pending; pass include_pending=true to see them.` : '';
        return { text: `No ${include_pending ? '' : 'accepted '}conventions for ${target.full_name}.${hint}` };
      }

      const shown = pool.slice(0, limit);
      const lines = shown.map((c, i) => {
        const tag = c.accepted ? '' : ' [pending]';
        const where = c.evidence_path ? ` (${c.evidence_path})` : '';
        return `${i + 1}.${tag} ${truncate(c.rule, 400)}${where}`;
      });
      const head = `Conventions for ${target.full_name}: ${accepted.length} accepted${include_pending ? `, ${pendingCount} pending` : ''}`;
      const foot = `Showing ${shown.length} of ${pool.length}.`;
      return { text: capText([head, ...lines, foot].join('\n')) };
    }),
});
