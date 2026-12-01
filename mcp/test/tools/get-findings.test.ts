import { describe, expect, it } from 'vitest';
import { getFindings as tool } from '../../src/tools/get-findings.js';
import { MAX_RESULT_CHARS } from '../../src/tools/format.js';
import { apiError, fakeApi, json } from '../helpers.js';

const finding = (i: number, over: Record<string, unknown> = {}) => ({
  id: `f${i}`, severity: 'SUGGESTION', category: 'style', title: `t${i}`,
  file: `src/f${String(i).padStart(3, '0')}.ts`, start_line: 1, end_line: 1,
  rationale: 'r'.repeat(900), suggestion: 's'.repeat(700), confidence: 0.5,
  accepted_at: null, dismissed_at: null, ...over,
});
const run = (over: Record<string, unknown> = {}) => ({
  run_id: 'run-1', agent_name: 'Security Reviewer', status: 'done', error: null, ...over,
});
const call = (res: unknown, args: Partial<{ response_format: 'concise' | 'detailed'; limit: number }> = {}) => {
  const { api } = fakeApi({ 'GET /runs/run-1/findings': json(res) });
  return tool.handler({ run_id: 'run-1', response_format: 'concise', limit: 20, ...args }, { api });
};

describe('get_findings', () => {
  it('formats a done run, sorted by severity then file/line, hiding dismissed', async () => {
    const r = await call({
      run: run(), pr_id: 'p',
      review: {
        verdict: 'request_changes', score: 42, findings: [
          finding(1, { severity: 'SUGGESTION', file: 'a.ts' }),
          finding(2, { severity: 'CRITICAL', category: 'security', file: 'src/api/auth.ts', start_line: 42, end_line: 48, title: 'Token compared with ==' }),
          finding(3, { severity: 'WARNING', file: 'b.ts' }),
          finding(4, { dismissed_at: '2025-01-01' }),
        ],
      },
    });
    const lines = r.text.split('\n');
    expect(lines[0]).toBe('Run run-1 · Security Reviewer · done · verdict request_changes · score 42/100');
    expect(lines[1]).toBe('Findings: 3 (1 critical, 1 warning, 1 suggestion); 1 dismissed hidden');
    expect(lines[2]).toBe('1. [CRITICAL] security · src/api/auth.ts:42-48 · Token compared with ==');
    expect(lines[3]).toContain('[WARNING]');
    expect(lines[4]).toContain('[SUGGESTION]');
    expect(lines.at(-1)).toBe('Showing 3 of 3.');
    expect(r.text).not.toContain('rationale');
  });

  it('running is a non-error "call again" message', async () => {
    const r = await call({ run: run({ status: 'running' }), review: null });
    expect(r.isError).toBeUndefined();
    expect(r.text).toMatch(/running.*~30s/);
  });

  it('failed shows the run error', async () => {
    const r = await call({ run: run({ status: 'failed', error: 'LLM key missing' }), review: null });
    expect(r.text).toContain('failed: LLM key missing');
  });

  it('done without a review yet is "finalizing"', async () => {
    const r = await call({ run: run(), review: null });
    expect(r.text).toMatch(/finalized/);
    expect(r.isError).toBeUndefined();
  });

  it('detailed adds id and truncates rationale (600) and suggestion (400)', async () => {
    const r = await call({ run: run(), review: { verdict: 'comment', score: 80, findings: [finding(1)] } }, { response_format: 'detailed' });
    expect(r.text).toContain('id: f1');
    const rat = r.text.split('\n').find((l) => l.includes('rationale:'))!;
    const sug = r.text.split('\n').find((l) => l.includes('suggestion:'))!;
    expect(rat.replace('   rationale: ', '').length).toBe(600);
    expect(sug.replace('   suggestion: ', '').length).toBe(400);
  });

  it('pages with limit and says what is shown', async () => {
    const findings = Array.from({ length: 30 }, (_, i) => finding(i));
    const r = await call({ run: run(), review: { verdict: 'comment', score: 70, findings } }, { limit: 5 });
    expect(r.text).toContain('Showing 5 of 30.');
    expect(r.text.split('\n').filter((l) => /^\d+\. \[/.test(l))).toHaveLength(5);
  });

  it('caps output at 8000 chars and says it truncated', async () => {
    const findings = Array.from({ length: 100 }, (_, i) => finding(i));
    const r = await call({ run: run(), review: { verdict: 'comment', score: 70, findings } }, { response_format: 'detailed', limit: 100 });
    expect(r.text.length).toBeLessThanOrEqual(MAX_RESULT_CHARS);
    expect(r.text).toMatch(/truncated/);
  });

  it('unknown run is an actionable error', async () => {
    const { api } = fakeApi({ 'GET /runs/run-1/findings': apiError(404, 'not_found', 'Run not found') });
    const r = await tool.handler({ run_id: 'run-1', response_format: 'concise', limit: 20 }, { api });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('run_agent_on_pull_request');
  });
});
