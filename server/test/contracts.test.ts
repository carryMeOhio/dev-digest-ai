import { describe, it, expect } from 'vitest';
import {
  Review,
  Finding,
  Intent,
  BlastRadius,
  BlastRadiusResponse,
  Risks,
  PrHistory,
  SmartDiff,
  Conformance,
  Onboarding,
  EvalRun,
  MemoryItem,
  RunTrace,
  Settings,
  Repo,
  PrDetail,
  PrIntentRecord,
  SettingsKnown,
  PullLookup,
  RunFindings,
} from '@devdigest/shared';

/**
 * Contract tests — parse/round-trip the fixtures from data.jsx/data2.jsx
 * so feature agents can rely on the schemas matching the prototype data.
 */
describe('AI contracts parse fixtures', () => {
  it('Review + Finding (data.jsx VERDICT/FINDINGS)', () => {
    const review = Review.parse({
      verdict: 'request_changes',
      summary: 'Two blockers before merge.',
      score: 61,
      findings: [
        {
          id: 'f1',
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded Stripe secret key in commit',
          file: 'src/config.ts',
          start_line: 12,
          end_line: 12,
          rationale: 'Line 12 contains a literal `sk_live_` Stripe key.',
          suggestion: 'Move to env and rotate.',
          confidence: 0.98,
          kind: 'secret_leak',
        },
      ],
    });
    expect(review.findings).toHaveLength(1);
    expect(review.score).toBe(61);
  });

  it('lethal-trifecta Finding variant', () => {
    const f = Finding.parse({
      id: 'f2',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Lethal trifecta',
      file: 'src/api/public/webhooks.ts',
      start_line: 61,
      end_line: 74,
      rationale: 'all three legs present',
      confidence: 0.79,
      kind: 'lethal_trifecta',
      trifecta_components: ['private_data_access', 'untrusted_input', 'exfil_path'],
      evidence: [{ component: 'untrusted_input', file: 'src/api/public/webhooks.ts', line: 61 }],
    });
    expect(f.trifecta_components).toContain('exfil_path');
  });

  it('Intent / BlastRadius / Risks / PrHistory', () => {
    expect(() =>
      Intent.parse({ intent: 'x', in_scope: ['a'], out_of_scope: ['b'] }),
    ).not.toThrow();
    expect(() =>
      BlastRadius.parse({
        changed_symbols: [{ name: 'rateLimit', file: 'a.ts', kind: 'function' }],
        downstream: [
          {
            symbol: 'rateLimit',
            callers: [{ name: 'publicRouter', file: 'b.ts', line: 23 }],
            endpoints_affected: ['GET /x'],
            crons_affected: ['c'],
          },
        ],
        summary: 's',
      }),
    ).not.toThrow();
    expect(() =>
      Risks.parse({
        risks: [{ kind: 'security', title: 't', explanation: 'e', severity: 'high', file_refs: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      PrHistory.parse({
        history: [
          {
            pr_number: 401,
            title: 't',
            merged_at: '2026-03-18',
            author: 'a',
            files_overlap: [],
            notes: 'n',
          },
        ],
      }),
    ).not.toThrow();
  });

  it('SmartDiff (data.jsx DIFF)', () => {
    const d = SmartDiff.parse({
      groups: [
        {
          role: 'core',
          files: [{ path: 'a.ts', additions: 84, deletions: 0, finding_lines: [28, 52] }],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 285, proposed_splits: [] },
    });
    expect(d.groups[0]!.role).toBe('core');
  });

  it('Conformance / Onboarding / EvalRun / MemoryItem', () => {
    expect(() =>
      Conformance.parse({
        spec_id: 's1',
        spec_title: 'Spec',
        items: [{ requirement: 'r', status: 'implemented' }],
        completeness_pct: 80,
      }),
    ).not.toThrow();
    expect(() =>
      Onboarding.parse({
        sections: [{ kind: 'architecture', title: 'T', body: 'b', links: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      EvalRun.parse({
        recall: 0.82,
        precision: 0.91,
        citation_accuracy: 0.95,
        traces_passed: 17,
        traces_total: 20,
        duration_ms: 12000,
        cost_usd: 0.23,
        per_trace: [{ name: 't01', pass: true, expected: 'x', actual: 'x' }],
      }),
    ).not.toThrow();
    expect(() =>
      MemoryItem.parse({
        content: 'c',
        scope: 'team',
        kind: 'decision',
        confidence: 0.92,
        sources: [{ pr: 401, context: 'ctx' }],
      }),
    ).not.toThrow();
  });

  it('RunTrace (data2.jsx TRACE single-document)', () => {
    const trace = RunTrace.parse({
      config: { agent: 'Security Reviewer', version: 'v7', model: 'gpt-4.1', pr: 482, source: 'local' },
      stats: { duration_ms: 8200, tokens_in: 14820, tokens_out: 1240, cost_usd: 0.012, findings: 3, grounding: '3/3 passed' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [{ tool: 'read_file', args: "'src/config.ts'", meta: '1,240 bytes', ms: 120 }],
      raw_output: '{}',
      memory_pulled: [{ pr: 288, text: 'verified via stripe-signature' }],
      specs_read: ['specs/security-baseline.md'],
      log: [{ t: '00.00', kind: 'info', msg: 'started' }],
    });
    expect(trace.tool_calls).toHaveLength(1);
  });
});

describe('platform DTOs', () => {
  it('Settings defaults + passthrough', () => {
    const s = Settings.parse({ extra_key: 'x' });
    expect(s.theme).toBe('dark');
    expect((s as Record<string, unknown>).extra_key).toBe('x');
  });

  it('Repo + PrDetail', () => {
    expect(() =>
      Repo.parse({
        id: 'r1',
        workspace_id: 'w1',
        owner: 'acme',
        name: 'payments-api',
        full_name: 'acme/payments-api',
        default_branch: 'main',
        clone_path: null,
        last_polled_at: null,
        created_by: null,
      }),
    ).not.toThrow();
    expect(() =>
      PrDetail.parse({
        number: 482,
        title: 't',
        author: 'a',
        branch: 'b',
        base: 'main',
        head_sha: 'sha',
        additions: 1,
        deletions: 0,
        files_count: 1,
        status: 'open',
        files: [],
        commits: [],
      }),
    ).not.toThrow();
  });

  it('PrIntentRecord parses a legacy record with defaults; SettingsKnown defaults intent_layer_enabled', () => {
    const rec = PrIntentRecord.parse({
      pr_id: 'p',
      intent: 'i',
      in_scope: [],
      out_of_scope: [],
      confidence: 'low',
      generated_at: '2026-01-01T00:00:00Z',
      status: 'ready',
    });
    expect(rec.risk_areas).toEqual([]);
    expect(rec.confidence_reasons).toEqual([]);
    expect(rec.sources).toEqual([]);
    expect(SettingsKnown.parse({}).intent_layer_enabled).toBe(true);
  });
});

describe('MCP lookup contracts', () => {
  const run = {
    run_id: 'r1',
    agent_id: 'a1',
    agent_name: 'Security Reviewer',
    provider: 'openai',
    model: 'gpt-4.1',
    status: 'done',
    error: null,
    duration_ms: 1200,
    tokens_in: 10,
    tokens_out: 5,
    cost_usd: 0.01,
    findings_count: 1,
    grounding: '1/1',
    ran_at: '2026-06-01T00:00:00.000Z',
    score: 42,
    blockers: 1,
  };

  it('PullLookup parses a lookup response', () => {
    const parsed = PullLookup.parse({
      pr_id: 'p1',
      repo_id: 'rp1',
      repo: 'acme/payments-api',
      number: 482,
      title: 'Add rate limiting',
      status: 'needs_review',
      head_sha: 'a1b2c3d4',
      refreshed: true,
    });
    expect(parsed.number).toBe(482);
  });

  it('PullLookup rejects an unknown status', () => {
    expect(() =>
      PullLookup.parse({
        pr_id: 'p1', repo_id: 'rp1', repo: 'a/b', number: 1, title: 't',
        status: 'bogus', head_sha: 'x', refreshed: false,
      }),
    ).toThrow();
  });

  it('RunFindings parses a run whose review is not persisted yet', () => {
    const parsed = RunFindings.parse({ run: { ...run, status: 'running' }, pr_id: 'p1', review: null });
    expect(parsed.review).toBeNull();
  });

  it('RunFindings parses a run with a review and one finding', () => {
    const parsed = RunFindings.parse({
      run,
      pr_id: 'p1',
      review: {
        id: 'rv1',
        pr_id: 'p1',
        agent_id: 'a1',
        run_id: 'r1',
        agent_name: 'Security Reviewer',
        kind: 'review',
        verdict: 'request_changes',
        summary: 'Hardcoded secret.',
        score: 42,
        model: 'gpt-4.1',
        created_at: '2026-06-01T00:00:00.000Z',
        findings: [
          {
            id: 'f1',
            severity: 'CRITICAL',
            category: 'security',
            title: 'Hardcoded Stripe secret key',
            file: 'src/config.ts',
            start_line: 11,
            end_line: 11,
            rationale: 'A live key is committed.',
            suggestion: null,
            confidence: 0.95,
            kind: 'finding',
            trifecta_components: null,
            evidence: null,
            review_id: 'rv1',
            accepted_at: null,
            dismissed_at: null,
          },
        ],
      },
    });
    expect(parsed.review?.findings).toHaveLength(1);
  });
});

describe('BlastRadiusResponse contract', () => {
  const valid = {
    blast: {
      changed_symbols: [{ name: 'rateLimit', file: 'a.ts', kind: 'function' }],
      downstream: [
        {
          symbol: 'rateLimit',
          callers: [{ name: 'router', file: 'b.ts', line: 3 }],
          endpoints_affected: ['GET /x'],
          crons_affected: [],
        },
      ],
      summary: 's',
    },
    stats: { symbols: 1, callers: 1, endpoints: 1, crons: 0 },
    unattributed_endpoints: [],
    degraded: false,
    reason: null,
    truncated: false,
    caller_cap: 20,
  };

  it('parses a valid response', () => {
    expect(() => BlastRadiusResponse.parse(valid)).not.toThrow();
  });

  it('accepts a degraded reason string', () => {
    expect(BlastRadiusResponse.parse({ ...valid, degraded: true, reason: 'no_data' }).reason).toBe('no_data');
  });

  it('rejects a missing stats block and non-integer counts', () => {
    const { stats: _s, ...noStats } = valid;
    expect(() => BlastRadiusResponse.parse(noStats)).toThrow();
    expect(() => BlastRadiusResponse.parse({ ...valid, stats: { ...valid.stats, callers: 1.5 } })).toThrow();
  });
});
