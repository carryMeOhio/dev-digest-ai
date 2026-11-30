import type { SmartDiff, SmartDiffFile, SmartDiffRole } from '@devdigest/shared';
import { classifyPath } from '../../platform/path-roles.js';
import { ROLE_ORDER, SPLIT_NAMES, SPLIT_SUGGESTION_MAX_LINES } from './constants.js';
import type { BuildSmartDiffInput } from './types.js';

/** Pure: classify, order and annotate a PR's files. */
export function buildSmartDiff({ files, anchors, percentiles }: BuildSmartDiffInput): SmartDiff {
  const linesByFile = new Map<string, Set<number>>();
  for (const a of anchors) {
    const set = linesByFile.get(a.file) ?? new Set<number>();
    set.add(a.endLine);
    linesByFile.set(a.file, set);
  }

  const byRole = new Map<SmartDiffRole, SmartDiffFile[]>();
  for (const f of files) {
    const role = classifyPath(f.path);
    const entry: SmartDiffFile = {
      path: f.path,
      pseudocode_summary: null,
      additions: f.additions,
      deletions: f.deletions,
      finding_lines: [...(linesByFile.get(f.path) ?? [])].sort((a, b) => a - b),
    };
    const list = byRole.get(role) ?? [];
    list.push(entry);
    byRole.set(role, list);
  }

  const changed = (f: SmartDiffFile) => f.additions + f.deletions;
  const byPath = (a: SmartDiffFile, b: SmartDiffFile) => a.path.localeCompare(b.path);

  const groups = ROLE_ORDER.flatMap((role) => {
    const list = byRole.get(role);
    if (!list || list.length === 0) return [];
    if (role === 'core') {
      list.sort(
        (a, b) =>
          (percentiles.get(b.path) ?? 0) - (percentiles.get(a.path) ?? 0) ||
          changed(b) - changed(a) ||
          byPath(a, b),
      );
    } else {
      list.sort(byPath);
    }
    return [{ role, files: list }];
  });

  const totalLines = groups.reduce((n, g) => n + g.files.reduce((m, f) => m + changed(f), 0), 0);
  const tooBig = totalLines > SPLIT_SUGGESTION_MAX_LINES;

  return {
    groups,
    split_suggestion: {
      too_big: tooBig,
      total_lines: totalLines,
      proposed_splits: tooBig
        ? groups.map((g) => ({ name: SPLIT_NAMES[g.role], files: g.files.map((f) => f.path) }))
        : [],
    },
  };
}
