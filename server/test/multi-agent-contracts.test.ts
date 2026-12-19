// Covers: AC-2 (MultiAgentRunRequest bounds + uniqueness), AC-24 (nullable agent_id), AC-31 (did_not_flag take) via MultiAgentRun round-trip
import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { MultiAgentRunRequest, MultiAgentRun } from '@devdigest/shared';

const ids = (n: number) => Array.from({ length: n }, () => randomUUID());

describe('AC-2 MultiAgentRunRequest', () => {
  // Would fail if: schema accepted a body outside 2..10 agents, or without agent_ids.
  it('rejects missing, 1 id and 11 ids', () => {
    // Out-of-range bodies must fail validation.
    expect(MultiAgentRunRequest.safeParse({}).success).toBe(false);
    expect(MultiAgentRunRequest.safeParse({ agent_ids: ids(1) }).success).toBe(false);
    expect(MultiAgentRunRequest.safeParse({ agent_ids: ids(11) }).success).toBe(false);
  });
  // Would fail if: duplicates were allowed.
  it('rejects duplicate ids', () => {
    const [a] = ids(1);
    const r = MultiAgentRunRequest.safeParse({ agent_ids: [a, a] });
    // Duplicate agent ids must fail on the agent_ids path.
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]!.path).toEqual(['agent_ids']);
  });
  // Would fail if: non-UUIDs were accepted.
  it('rejects non-uuid ids', () => {
    // Agent ids must be UUIDs.
    expect(MultiAgentRunRequest.safeParse({ agent_ids: ['a', 'b'] }).success).toBe(false);
  });
  // Would fail if: boundaries 2 and 10 were rejected.
  it('accepts 2 and 10 unique ids', () => {
    // Both boundaries are valid.
    expect(MultiAgentRunRequest.safeParse({ agent_ids: ids(2) }).success).toBe(true);
    expect(MultiAgentRunRequest.safeParse({ agent_ids: ids(10) }).success).toBe(true);
  });
});

describe('MultiAgentRun round-trip', () => {
  // Would fail if: agent_id were non-nullable or did_not_flag verdict not allowed.
  it('parses a run with a deleted-agent column and a did_not_flag take', () => {
    const run = {
      id: 'm1',
      pr_id: 'p1',
      pr_number: 482,
      pr_title: 'T',
      ran_at: '2026-01-15T12:00:00Z',
      status: 'partial',
      agent_count: 2,
      concurrency: 4,
      total_duration_ms: null,
      total_cost_usd: null,
      columns: [
        {
          run_id: 'r1',
          agent_id: null,
          agent_name: 'Deleted agent',
          provider: null,
          model: null,
          status: 'failed',
          verdict: null,
          score: null,
          summary: null,
          duration_ms: null,
          cost_usd: null,
          error: 'boom',
          started_at: null,
          findings: [],
        },
      ],
      groups: [
        {
          id: 'f1',
          file: 'a.ts',
          start_line: 1,
          end_line: 2,
          title: 't',
          conflict: true,
          takes: [
            {
              run_id: 'r1',
              agent_id: null,
              agent_name: 'Deleted agent',
              column_status: 'done',
              verdict: 'did_not_flag',
              title: null,
              findings: [],
            },
          ],
        },
      ],
    };
    // The fixture is a valid MultiAgentRun and survives parsing unchanged.
    expect(MultiAgentRun.parse(run)).toEqual(run);
  });
});
