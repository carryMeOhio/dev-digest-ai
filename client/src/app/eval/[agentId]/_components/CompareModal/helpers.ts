/* Pure helpers for the compare modal (React-free). */
import type { EvalCompare } from "@devdigest/shared";
import { formatCost } from "@/lib/format";
import { pct } from "@/components/eval/helpers";

export interface CompareRow {
  key: "recall" | "precision" | "citation_accuracy" | "invalid_citations" | "pass_rate" | "cost_usd";
  from: string;
  to: string;
  delta: string;
}

const pts = (d: number | null) => {
  if (d == null) return "—";
  const n = Math.round(d * 100);
  return `${n > 0 ? "+" : ""}${n}pt`;
};
const pctVal = (n: number | null) => (n == null ? "—" : `${pct(n)}%`);
const rate = (r: { passed: number; total: number }) => (r.total > 0 ? r.passed / r.total : null);
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;

/** "78% → 82%" style rows, one per compared metric (AC-57). */
export function compareRows(c: EvalCompare): CompareRow[] {
  const { a, b, deltas: d } = c;
  const costDelta =
    d.cost_usd == null ? "—" : `${d.cost_usd > 0 ? "+" : d.cost_usd < 0 ? "−" : ""}${formatCost(Math.abs(d.cost_usd))}`;
  return [
    { key: "recall", from: pctVal(a.recall), to: pctVal(b.recall), delta: pts(d.recall) },
    { key: "precision", from: pctVal(a.precision), to: pctVal(b.precision), delta: pts(d.precision) },
    { key: "citation_accuracy", from: pctVal(a.citation_accuracy), to: pctVal(b.citation_accuracy), delta: pts(d.citation_accuracy) },
    { key: "invalid_citations", from: String(a.invalid_citations), to: String(b.invalid_citations), delta: signed(d.invalid_citations) },
    { key: "pass_rate", from: pctVal(rate(a)), to: pctVal(rate(b)), delta: pts(d.pass_rate) },
    { key: "cost_usd", from: formatCost(a.cost_usd), to: formatCost(b.cost_usd), delta: costDelta },
  ];
}

/** Text prefix for a prompt diff line; never color-only (AC-58). */
export const DIFF_PREFIX = { "+": "+", "-": "−", " ": " " } as const;
