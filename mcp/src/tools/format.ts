export const MAX_RESULT_CHARS = 8000;
export const RATIONALE_MAX = 600;
export const SUGGESTION_MAX = 400;

const SEVERITY_ORDER: Record<string, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

export function truncate(s: string, max: number): string {
  const flat = s.trim();
  return flat.length <= max ? flat : `${flat.slice(0, Math.max(0, max - 1))}…`;
}

/** Hard cap on a tool result; says so when it cuts. */
export function capText(text: string, max = MAX_RESULT_CHARS): string {
  if (text.length <= max) return text;
  const note = '\n… output truncated; narrow with limit or response_format=concise.';
  return text.slice(0, max - note.length) + note;
}

export function severityRank(sev: string): number {
  return SEVERITY_ORDER[sev.toUpperCase()] ?? 3;
}

/** Severity, then file, then start line. Does not mutate the input. */
export function sortFindings<T extends { severity: string; file: string; start_line: number }>(
  items: readonly T[],
): T[] {
  return [...items].sort(
    (a, b) =>
      severityRank(a.severity) - severityRank(b.severity) ||
      a.file.localeCompare(b.file) ||
      a.start_line - b.start_line,
  );
}

export function lineRange(start: number, end: number): string {
  return end > start ? `${start}-${end}` : `${start}`;
}
