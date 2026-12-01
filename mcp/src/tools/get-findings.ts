import { z } from 'zod';
import { RunFindings, type FindingRecord } from '../api/schemas.js';
import { ApiError } from '../api/client.js';
import {
  capText,
  lineRange,
  RATIONALE_MAX,
  severityRank,
  sortFindings,
  SUGGESTION_MAX,
  truncate,
} from './format.js';
import { guard, ToolError } from './tool-errors.js';
import { defineTool, READ_ONLY } from './types.js';

function formatFinding(f: FindingRecord, n: number, detailed: boolean): string {
  const head = `${n}. [${f.severity.toUpperCase()}] ${f.category} · ${f.file}:${lineRange(f.start_line, f.end_line)} · ${f.title}`;
  if (!detailed) return head;
  const extra = [`   id: ${f.id}`];
  if (f.rationale) extra.push(`   rationale: ${truncate(f.rationale, RATIONALE_MAX)}`);
  if (f.suggestion) extra.push(`   suggestion: ${truncate(f.suggestion, SUGGESTION_MAX)}`);
  return [head, ...extra].join('\n');
}

export const getFindings = defineTool({
  name: 'get_findings',
  description:
    'Get the status and findings of one review run. If it is still running, call again in ~30s.',
  shape: {
    run_id: z.string(),
    response_format: z.enum(['concise', 'detailed']).default('concise'),
    limit: z.number().int().min(1).max(100).default(20),
  },
  annotations: READ_ONLY,
  handler: ({ run_id, response_format, limit }, { api }) =>
    guard(async () => {
      const data = await api
        .get(`/runs/${encodeURIComponent(run_id)}/findings`, RunFindings)
        .catch((err: unknown) => {
          if (err instanceof ApiError && err.status === 404) {
            throw new ToolError(`Run ${run_id} not found. Use a run_id returned by run_agent_on_pull_request.`);
          }
          throw err;
        });

      const { run, review } = data;
      const label = `Run ${run.run_id} · ${run.agent_name ?? 'unknown agent'}`;
      const status = run.status ?? 'unknown';

      if (status === 'running') {
        return { text: `${label} · running. Not finished yet; call get_findings again in ~30s.` };
      }
      if (status === 'failed') {
        return { text: `${label} · failed: ${run.error ?? 'no error message recorded'}` };
      }
      if (status === 'cancelled') {
        return { text: `${label} · cancelled. No findings.` };
      }
      if (!review) {
        return { text: `${label} · ${status}. Review is being finalized; call get_findings again in ~10s.` };
      }

      const visible = review.findings.filter((f) => !f.dismissed_at);
      const dismissed = review.findings.length - visible.length;
      const sorted = sortFindings(visible);

      const counts = ['CRITICAL', 'WARNING', 'SUGGESTION']
        .map((s) => [s, sorted.filter((f) => severityRank(f.severity) === severityRank(s)).length] as const)
        .filter(([, c]) => c > 0)
        .map(([s, c]) => `${c} ${s.toLowerCase()}`);

      const header = [
        `${label} · ${status} · verdict ${review.verdict ?? 'n/a'} · score ${review.score ?? 'n/a'}/100`,
        `Findings: ${sorted.length}${counts.length ? ` (${counts.join(', ')})` : ''}${dismissed ? `; ${dismissed} dismissed hidden` : ''}`,
      ];

      const shown = sorted.slice(0, limit);
      const lines = shown.map((f, i) => formatFinding(f, i + 1, response_format === 'detailed'));
      const footer = `Showing ${shown.length} of ${sorted.length}.${shown.length < sorted.length ? ' Raise limit (max 100) to see more.' : ''}`;

      return { text: capText([...header, ...lines, footer].join('\n')) };
    }),
});
