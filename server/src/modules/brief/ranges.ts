/**
 * Changed-line ranges (new-file numbering) from a unified-diff patch. Only the
 * numbers in `@@ -a,b +c,d @@` headers are read; patch bodies and the trailing
 * section text after the second `@@` are file content and never leave here.
 */

const HUNK_RE = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

export function changedLineRanges(patch: string | null): Array<[number, number]> {
  if (!patch) return [];
  const out: Array<[number, number]> = [];
  for (const line of patch.split('\n')) {
    if (!line.startsWith('@@')) continue;
    const m = HUNK_RE.exec(line);
    if (!m) continue;
    const start = Number(m[1]);
    const count = m[2] === undefined ? 1 : Number(m[2]);
    if (count <= 0) continue;
    out.push([start, start + count - 1]);
  }
  return out;
}

export function inRanges(line: number, ranges: ReadonlyArray<readonly [number, number]>): boolean {
  return ranges.some(([a, b]) => line >= a && line <= b);
}
