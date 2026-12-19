// Covers: AC-15 (run status derivation), AC-21 (total cost), AC-22 (wall clock), AC-26/AC-27 (estimate means)
import { describe, it, expect } from 'vitest';
import type { MultiAgentColumnStatus } from '@devdigest/shared';
import { deriveMultiRunStatus, totalCost, wallClockMs, meanEstimate } from '../src/modules/multi-agent/helpers.js';

type S = MultiAgentColumnStatus;

describe('AC-15 deriveMultiRunStatus', () => {
  // Would fail if: any row of the table maps to a different run status.
  it.each<[S[], string]>([
    [['queued', 'done'], 'running'],
    [['running', 'failed'], 'running'],
    [['done', 'done'], 'done'],
    [['done', 'failed'], 'partial'],
    [['done', 'cancelled'], 'partial'],
    [['failed', 'failed'], 'failed'],
    [['failed', 'cancelled'], 'failed'],
    [['cancelled', 'cancelled'], 'cancelled'],
    [[], 'failed'],
  ])('%j -> %s', (statuses, want) => {
    // Status follows the AC-15 table.
    expect(deriveMultiRunStatus(statuses)).toBe(want);
  });
});

describe('AC-21 totalCost', () => {
  const col = (status: string, cost_usd: number | null) => ({ status, cost_usd });
  // Would fail if: sum is wrong, failed columns counted, or a null done cost is treated as 0.
  it('sums done columns only', () => {
    // 0.02 + 0.03 with failed ignored.
    expect(totalCost([col('done', 0.02), col('done', 0.03), col('failed', 9)])).toBeCloseTo(0.05, 10);
  });
  it('is null when a done cost is unknown', () => {
    // Unknown cost must not be under-reported.
    expect(totalCost([col('done', 0.02), col('done', null)])).toBeNull();
  });
  it('is null when nothing is done', () => {
    // No done columns means no total.
    expect(totalCost([col('failed', 1)])).toBeNull();
  });
});

describe('AC-22 wallClockMs', () => {
  const ranAt = new Date('2026-01-15T12:00:00Z');
  const fin = new Date('2026-01-15T12:00:07.500Z');
  // Would fail if: wall clock isn't finished - ran, or is reported while running.
  it('is finished minus ran when finished', () => {
    // 7.5 s.
    expect(wallClockMs(ranAt, fin, 'done')).toBe(7500);
  });
  it('is null while running', () => {
    // No total while in flight.
    expect(wallClockMs(ranAt, fin, 'running')).toBeNull();
  });
  it('is null when never finished', () => {
    // Reaped/unfinished runs have no wall clock.
    expect(wallClockMs(ranAt, null, 'failed')).toBeNull();
  });
});

describe('AC-26/AC-27 meanEstimate', () => {
  // Would fail if: null costs counted as zero, or empty sample not null.
  it('averages cost only over non-null values', () => {
    const r = meanEstimate([
      { durationMs: 1000, costUsd: 0.04 },
      { durationMs: 3000, costUsd: null },
      { durationMs: 2000, costUsd: 0.06 },
    ]);
    // Cost mean = (0.04+0.06)/2; duration mean = 2000; sample 3.
    expect(r.mean_cost_usd).toBeCloseTo(0.05, 10);
    expect(r.mean_duration_ms).toBe(2000);
    expect(r.sample_size).toBe(3);
  });
  it('all-null costs give null cost', () => {
    // No known cost means null, not 0.
    expect(meanEstimate([{ durationMs: 1, costUsd: null }, { durationMs: 1, costUsd: null }]).mean_cost_usd).toBeNull();
  });
  it('empty sample gives size 0 and nulls', () => {
    // AC-26.
    expect(meanEstimate([])).toEqual({ sample_size: 0, mean_duration_ms: null, mean_cost_usd: null });
  });
});
