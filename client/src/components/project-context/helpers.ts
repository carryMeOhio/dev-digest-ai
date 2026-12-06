/* Pure helpers for the project-context UI (no React). Mirror the server's
   run-time budget rule so the tabs predict exactly what a run will include. */
import type { ContextDoc, ContextInheritedDoc } from "@devdigest/shared";

/** One row in the attach list. `doc` is null for an attached path no longer in the repo. */
export interface DocRow {
  path: string;
  doc: ContextDoc | null;
  attached: boolean;
}

/**
 * Attached rows first, in attachment order (including `missing` ones whose
 * file is gone), then unattached rows by path.
 */
export function orderRows(docs: ContextDoc[], attachedPaths: string[]): DocRow[] {
  const byPath = new Map(docs.map((d) => [d.path, d]));
  const attachedSet = new Set(attachedPaths);
  const attached = attachedPaths.map((path) => ({
    path,
    doc: byPath.get(path) ?? null,
    attached: true,
  }));
  const rest = docs
    .filter((d) => !attachedSet.has(d.path))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((doc) => ({ path: doc.path, doc, attached: false }));
  return [...attached, ...rest];
}

/** Case-insensitive substring match on the path. */
export function filterByPath(rows: DocRow[], query: string): DocRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) => r.path.toLowerCase().includes(q));
}

export interface EffectiveDoc {
  path: string;
  source: "agent" | "skill";
  skillName?: string;
}

/** Direct attachments first, then inherited ones; each path appears once. */
export function effectiveDocs(
  attachedPaths: string[],
  inherited: ContextInheritedDoc[],
): EffectiveDoc[] {
  const seen = new Set<string>();
  const out: EffectiveDoc[] = [];
  for (const path of attachedPaths) {
    if (seen.has(path)) continue;
    seen.add(path);
    out.push({ path, source: "agent" });
  }
  for (const doc of inherited) {
    if (seen.has(doc.path)) continue;
    seen.add(doc.path);
    out.push({ path: doc.path, source: "skill", skillName: doc.skill_name });
  }
  return out;
}

export interface BudgetPlan {
  /** Tokens of every counted doc, included or skipped (heading excluded). */
  docsTotal: number;
  /** Paths that would be skipped: the first doc to overflow and all later counted docs. */
  skipped: Set<string>;
  over: boolean;
}

/**
 * Docs-only stop-at-first-overflow rule, identical to the run-time resolver.
 * Entries with `tokens: null` (missing, too large, unreadable) contribute 0
 * and are never counted.
 */
export function budgetPlan(
  docs: { path: string; tokens: number | null }[],
  budget: number,
): BudgetPlan {
  let running = 0;
  let docsTotal = 0;
  let stopped = false;
  const skipped = new Set<string>();
  for (const d of docs) {
    if (d.tokens == null) continue;
    docsTotal += d.tokens;
    if (stopped || running + d.tokens > budget) {
      stopped = true;
      skipped.add(d.path);
    } else {
      running += d.tokens;
    }
  }
  return { docsTotal, skipped, over: skipped.size > 0 };
}

/** Displayed total: docs plus the section heading, which only exists when a doc does. */
export function displayTotal(docsTotal: number, headingTokens: number, docCount: number): number {
  return docCount > 0 ? docsTotal + headingTokens : 0;
}

/** How many of `attached` exist in the repo's doc list (the "X" in "X of Y"). */
export function attachedCount(attached: string[], docs: ContextDoc[]): number {
  const known = new Set(docs.map((d) => d.path));
  return attached.filter((p) => known.has(p)).length;
}

/** Token count a doc contributes to the budget, or null when it can't be used. */
export function usableTokens(doc: ContextDoc | null | undefined): number | null {
  return doc && doc.status === "ok" ? doc.tokens : null;
}
