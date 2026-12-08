import type { BriefDerivation, PrBrief } from '@devdigest/shared';
import { MAX_FOCUS, MAX_REASON, MAX_RISKS, MAX_RISK_TITLE, MAX_SUMMARY } from './constants.js';
import { inRanges } from './ranges.js';

const clip = (s: string, n: number) => s.trim().slice(0, n);

/**
 * Ground the model output against the PR's own files: unknown files are
 * dropped, lines outside every changed range become null, and everything is
 * clamped to the contract limits. `files` maps path to changed-line ranges.
 */
export function groundBrief(
  d: BriefDerivation,
  files: Map<string, [number, number][]>,
): { brief: PrBrief; dropped: number } {
  let dropped = 0;
  const lineFor = (file: string, line: number | null): number | null => {
    if (line === null || line <= 0) return null;
    return inRanges(line, files.get(file) ?? []) ? line : null;
  };

  const known = d.risk_areas.filter((r) => files.has(r.file));
  dropped += d.risk_areas.length - known.length;
  const risks = known.slice(0, MAX_RISKS);
  dropped += known.length - risks.length;

  const knownFocus = d.review_focus.filter((f) => files.has(f.file));
  dropped += d.review_focus.length - knownFocus.length;
  const focus = knownFocus.slice(0, MAX_FOCUS);
  dropped += knownFocus.length - focus.length;

  return {
    brief: {
      summary: clip(d.summary, MAX_SUMMARY),
      risk_areas: risks.map((r) => ({
        title: clip(r.title, MAX_RISK_TITLE),
        explanation: r.explanation.trim(),
        severity: r.severity,
        kind: r.kind,
        file: r.file,
        line: lineFor(r.file, r.line),
      })),
      review_focus: focus.map((f) => ({
        file: f.file,
        line: lineFor(f.file, f.line),
        reason: clip(f.reason, MAX_REASON),
      })),
    },
    dropped,
  };
}
