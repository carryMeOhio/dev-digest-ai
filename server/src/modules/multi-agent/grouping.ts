import type { AgentColumn, FindingGroup, FindingRecord, GroupTake, Severity, TriageState } from '@devdigest/shared';
import { SEVERITY_RANK, TITLE_JACCARD_MIN, TITLE_TOKEN_MIN_LEN } from './constants.js';

/** Pure, deterministic grouping of findings across agent columns. Zero LLM calls (NFR-5). */

export function titleTokens(title: string): Set<string> {
  const words = title.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return new Set(words.filter((w) => w.length >= TITLE_TOKEN_MIN_LEN));
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

type Loc = Pick<FindingRecord, 'file' | 'start_line' | 'end_line' | 'category' | 'title'>;

/** Same file, overlapping inclusive ranges, and same category or similar title. */
export function findingsMatch(a: Loc, b: Loc): boolean {
  if (a.file !== b.file) return false;
  const aEnd = a.end_line ?? a.start_line;
  const bEnd = b.end_line ?? b.start_line;
  if (!(a.start_line <= bEnd && b.start_line <= aEnd)) return false;
  if (a.category === b.category) return true;
  return jaccard(titleTokens(a.title), titleTokens(b.title)) >= TITLE_JACCARD_MIN;
}

const triageOf = (f: FindingRecord): TriageState =>
  f.accepted_at ? 'accepted' : f.dismissed_at ? 'dismissed' : 'pending';

interface Item {
  f: FindingRecord;
  col: number;
}

export function buildGroups(columns: AgentColumn[]): FindingGroup[] {
  const items: Item[] = [];
  columns.forEach((c, col) => {
    for (const f of c.findings) items.push({ f, col });
  });

  // Union-find: groups are transitive (AC-30).
  const parent = items.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (items[i]!.col === items[j]!.col) continue;
      if (findingsMatch(items[i]!.f, items[j]!.f)) {
        const ri = find(i);
        const rj = find(j);
        if (ri !== rj) parent[rj] = ri;
      }
    }
  }

  const clusters = new Map<number, Item[]>();
  items.forEach((it, i) => {
    const r = find(i);
    const list = clusters.get(r);
    if (list) list.push(it);
    else clusters.set(r, [it]);
  });

  const groups: FindingGroup[] = [];
  for (const members of clusters.values()) {
    // Label finding: highest severity, ties to the earliest column.
    const label = members.reduce((best, m) => {
      const d = SEVERITY_RANK[m.f.severity] - SEVERITY_RANK[best.f.severity];
      return d > 0 || (d === 0 && m.col < best.col) ? m : best;
    });
    const takes: GroupTake[] = columns.map((c, col) => {
      const base = {
        run_id: c.run_id,
        agent_id: c.agent_id,
        agent_name: c.agent_name,
        column_status: c.status,
      };
      if (c.status !== 'done') return { ...base, verdict: null, title: null, findings: [] };
      const mine = members.filter((m) => m.col === col).map((m) => m.f);
      if (mine.length === 0) return { ...base, verdict: 'did_not_flag' as const, title: null, findings: [] };
      const top = mine.reduce((b, f) => (SEVERITY_RANK[f.severity] > SEVERITY_RANK[b.severity] ? f : b));
      return {
        ...base,
        verdict: top.severity as Severity,
        title: top.title,
        findings: mine.map((f) => ({ id: f.id, severity: f.severity, title: f.title, triage: triageOf(f) })),
      };
    });

    const doneVerdicts = takes.filter((t) => t.column_status === 'done').map((t) => t.verdict);
    const conflict =
      doneVerdicts.includes('did_not_flag') ||
      new Set(doneVerdicts.filter((v) => v !== 'did_not_flag')).size > 1;

    groups.push({
      id: members.map((m) => m.f.id).sort()[0]!,
      file: label.f.file,
      start_line: Math.min(...members.map((m) => m.f.start_line)),
      end_line: Math.max(...members.map((m) => m.f.end_line ?? m.f.start_line)),
      title: label.f.title,
      conflict,
      takes,
    });
  }

  groups.sort((a, b) => a.file.localeCompare(b.file) || a.start_line - b.start_line || a.id.localeCompare(b.id));
  return groups;
}
