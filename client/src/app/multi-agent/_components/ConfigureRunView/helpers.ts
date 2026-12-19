import type { AgentRunEstimate } from "@devdigest/shared";
import type { PrMeta } from "@/lib/types";

export interface EstimateLine {
  timeMs: number;
  cost: number;
  withoutEstimate: number;
}

/**
 * Time and cost estimate for the checked agents. Agents with no past runs
 * (sample_size 0) are excluded from the numbers and only counted.
 * time = max(longest mean, sum of means / cap); cost = sum of known mean costs.
 * Returns null when nothing is checked.
 */
export function estimateLine(checked: AgentRunEstimate[], cap: number): EstimateLine | null {
  if (checked.length === 0) return null;
  const sized = checked.filter((e) => e.sample_size > 0 && e.mean_duration_ms != null);
  const durations = sized.map((e) => e.mean_duration_ms as number);
  const sum = durations.reduce((a, b) => a + b, 0);
  const longest = durations.reduce((a, b) => Math.max(a, b), 0);
  const timeMs = Math.max(longest, sum / Math.max(1, cap));
  const cost = sized.reduce((a, e) => a + (e.mean_cost_usd ?? 0), 0);
  return { timeMs, cost, withoutEstimate: checked.length - sized.length };
}

/** Newest first: by opened_at when present, otherwise by PR number. */
export function sortPullsNewestFirst(pulls: PrMeta[]): PrMeta[] {
  return [...pulls].sort((a, b) => {
    const ta = a.opened_at ? Date.parse(a.opened_at) : NaN;
    const tb = b.opened_at ? Date.parse(b.opened_at) : NaN;
    if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return tb - ta;
    return b.number - a.number;
  });
}

/** The ?pr value if it names a PR of the active repo's list, else null. */
export function resolveSelectedPr(pulls: PrMeta[], param: string | null): PrMeta | null {
  if (!param) return null;
  return pulls.find((p) => p.id === param) ?? null;
}

/** Compact relative time ("now", "5m", "3h", "2d"); "—" when unparseable. */
export function relativeAgo(iso: string | null | undefined, nowMs: number = Date.now()): string {
  if (!iso) return "—";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "—";
  const m = Math.max(0, Math.round((nowMs - then) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}
