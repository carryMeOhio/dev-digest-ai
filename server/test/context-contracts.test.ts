import { describe, it, expect } from 'vitest';
import {
  ContextDocPath,
  ContextAttachmentsUpdate,
  SettingsKnown,
  RunTrace,
} from '@devdigest/shared';

describe('project-context contracts', () => {
  it.each(['../../etc/passwd.md', '/etc/x.md', 'a\\b.md', 'a\u0000.md', 'a/../b.md', ''])(
    'ContextDocPath rejects %j (AC-14)',
    (p) => {
      expect(ContextDocPath.safeParse(p).success).toBe(false);
    },
  );

  it('ContextDocPath accepts normal repo paths', () => {
    expect(ContextDocPath.safeParse('docs/specs/a..b.md').success).toBe(true);
  });

  it('attachments update rejects duplicates', () => {
    expect(ContextAttachmentsUpdate.safeParse({ paths: ['a.md', 'a.md'] }).success).toBe(false);
    expect(ContextAttachmentsUpdate.safeParse({ paths: ['a.md', 'b.md'] }).success).toBe(true);
  });

  it.each([0, -1, 1.5, 'abc', 200001])('budget rejects %j (AC-61)', (v) => {
    expect(SettingsKnown.safeParse({ project_context_budget: v }).success).toBe(false);
  });

  it('budget accepts the cap and defaults to 8000 (AC-59)', () => {
    expect(SettingsKnown.parse({ project_context_budget: 200000 }).project_context_budget).toBe(200000);
    expect(SettingsKnown.parse({}).project_context_budget).toBe(8000);
  });

  it('RunTrace without context_docs parses to [] (AC-53, NFR-11)', () => {
    const t = RunTrace.parse({
      config: { agent: 'a', model: 'm' },
      stats: { duration_ms: 1, tokens_in: 1, tokens_out: 1, findings: 0, grounding: '0/0', cost_usd: null },
      prompt_assembly: { system: '', specs: null, user: '' },
      tool_calls: [],
      raw_output: '',
      memory_pulled: [],
      specs_read: [],
      log: [],
    } as unknown);
    expect(t.context_docs).toEqual([]);
  });
});
