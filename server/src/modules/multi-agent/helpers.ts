import type { MultiAgentColumnStatus, MultiAgentRunStatus } from '@devdigest/shared';

/** Pure multi-run derivations (no DB, no framework imports). */

/** Run status from its column statuses (AC-15). Empty → failed. */
export function deriveMultiRunStatus(statuses: MultiAgentColumnStatus[]): MultiAgentRunStatus {
  if (statuses.length === 0) return 'failed';
  if (statuses.some((s) => s === 'queued' || s === 'running')) return 'running';
  const done = statuses.filter((s) => s === 'done').length;
  if (done === statuses.length) return 'done';
  if (done > 0) return 'partial';
  if (statuses.every((s) => s === 'cancelled')) return 'cancelled';
  return 'failed';
}

/** Sum of done columns' cost; null if any done cost is unknown or nothing is done (AC-21). */
export function totalCost(columns: { status: string; cost_usd: number | null }[]): number | null {
  const done = columns.filter((c) => c.status === 'done');
  if (done.length === 0) return null;
  let sum = 0;
  for (const c of done) {
    if (c.cost_usd == null) return null;
    sum += c.cost_usd;
  }
  return sum;
}

/** Wall clock of the multi-run; null while running or when it never finished (AC-22). */
export function wallClockMs(ranAt: Date, finishedAt: Date | null, status: MultiAgentRunStatus): number | null {
  if (status === 'running' || !finishedAt) return null;
  return Math.max(0, Math.round(finishedAt.getTime() - ranAt.getTime()));
}

/** Mean duration and cost over an agent's sampled done runs (AC-26, AC-27). */
export function meanEstimate(rows: { durationMs: number | null; costUsd: number | null }[]): {
  sample_size: number;
  mean_duration_ms: number | null;
  mean_cost_usd: number | null;
} {
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return {
    sample_size: rows.length,
    mean_duration_ms: mean(rows.flatMap((r) => (r.durationMs == null ? [] : [r.durationMs]))),
    mean_cost_usd: mean(rows.flatMap((r) => (r.costUsd == null ? [] : [r.costUsd]))),
  };
}
