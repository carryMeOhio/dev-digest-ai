import type { EvalPromptDiffLine } from '@devdigest/shared';
import { PROMPT_DIFF_MAX_LINES } from './constants.js';

/** Line diff via LCS. Beyond the cap, emits all removals then all additions (AC-57). */
export function lineDiff(a: string, b: string): EvalPromptDiffLine[] {
  const x = a.split('\n');
  const y = b.split('\n');
  if (x.length > PROMPT_DIFF_MAX_LINES || y.length > PROMPT_DIFF_MAX_LINES) {
    return [
      ...x.map((text) => ({ op: '-' as const, text })),
      ...y.map((text) => ({ op: '+' as const, text })),
    ];
  }
  const n = x.length;
  const m = y.length;
  // lcs[i][j] = LCS length of x[i..] and y[j..]
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] = x[i] === y[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: EvalPromptDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      out.push({ op: ' ', text: x[i]! });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ op: '-', text: x[i]! });
      i++;
    } else {
      out.push({ op: '+', text: y[j]! });
      j++;
    }
  }
  while (i < n) out.push({ op: '-', text: x[i++]! });
  while (j < m) out.push({ op: '+', text: y[j++]! });
  return out;
}
