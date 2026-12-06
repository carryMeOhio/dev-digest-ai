/* Pure helpers for the Files changed tab: order param, finding anchoring and
   per-file counts, and resolving the server's role groups against real files. */
import type {
  FindingRecord,
  PrFile,
  Severity,
  SmartDiff,
  SmartDiffFile,
} from "@devdigest/shared";
import { parsePatch } from "@/components/diff-viewer";
import { SEVERITY_ORDER } from "../constants";
import { ORIGINAL_ORDER, ROLE_ORDER } from "./constants";
import type { AnchoredFindings, DiffOrder, FileGroup } from "./types";

const rank = (sev: string) => SEVERITY_ORDER[sev] ?? 9;

/** Absent / unknown = smart; only `original` switches to GitHub order. */
export function parseOrder(value: string | null | undefined): DiffOrder {
  return value === ORIGINAL_ORDER ? "original" : "smart";
}

/** A finding the reviewer hasn't dismissed. */
export function isOpenFinding(f: FindingRecord): boolean {
  return !f.dismissed_at;
}

export function findingsByFile(findings: FindingRecord[]): Map<string, FindingRecord[]> {
  const out = new Map<string, FindingRecord[]>();
  for (const f of findings) {
    const list = out.get(f.file);
    if (list) list.push(f);
    else out.set(f.file, [f]);
  }
  return out;
}

const bySeverityThenLine = (a: FindingRecord, b: FindingRecord) =>
  rank(a.severity) - rank(b.severity) ||
  (a.end_line ?? a.start_line) - (b.end_line ?? b.start_line);

/** Anchor findings to the new-side line (`end_line ?? start_line`) of an add/ctx row. */
export function anchorFindings(
  patch: string | null | undefined,
  findings: FindingRecord[],
): AnchoredFindings {
  const rendered = new Set<number>();
  for (const ln of parsePatch(patch)) {
    if ((ln.kind === "add" || ln.kind === "ctx") && ln.newNo != null) rendered.add(ln.newNo);
  }
  const byLine = new Map<number, FindingRecord[]>();
  const unanchored: FindingRecord[] = [];
  for (const f of [...findings].sort(bySeverityThenLine)) {
    const line = f.end_line ?? f.start_line;
    if (rendered.has(line)) {
      const list = byLine.get(line);
      if (list) list.push(f);
      else byLine.set(line, [f]);
    } else {
      unanchored.push(f);
    }
  }
  return { byLine, unanchored };
}

/** Most severe severity on a line; open findings win, dismissed only when all are dismissed. */
export function lineSeverity(findings: FindingRecord[]): Severity | null {
  const open = findings.filter(isOpenFinding);
  const pool = open.length > 0 ? open : findings;
  let best: Severity | null = null;
  for (const f of pool) if (best === null || rank(f.severity) < rank(best)) best = f.severity;
  return best;
}

export function fileHasOpenFindings(findings: FindingRecord[] | undefined): boolean {
  return !!findings && findings.some(isOpenFinding);
}

export function countFilesWithOpenFindings(
  files: PrFile[],
  byFile: Map<string, FindingRecord[]>,
): number {
  return files.filter((f) => fileHasOpenFindings(byFile.get(f.path))).length;
}

export function smartFileByPath(smart: SmartDiff | undefined): Map<string, SmartDiffFile> {
  const out = new Map<string, SmartDiffFile>();
  for (const g of smart?.groups ?? []) for (const f of g.files) out.set(f.path, f);
  return out;
}

/** Resolve server groups to real files: unknown paths dropped, unmatched files go to wiring. */
export function groupFiles(smart: SmartDiff, files: PrFile[]): FileGroup[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const placed = new Set<string>();
  const groups: FileGroup[] = smart.groups.map((g) => ({
    role: g.role,
    files: g.files.flatMap((sf) => {
      const file = byPath.get(sf.path);
      if (!file || placed.has(sf.path)) return [];
      placed.add(sf.path);
      return [file];
    }),
  }));
  const unmatched = files.filter((f) => !placed.has(f.path));
  if (unmatched.length > 0) {
    const wiring = groups.find((g) => g.role === "wiring");
    if (wiring) wiring.files.push(...unmatched);
    else {
      // Keep ROLE_ORDER when the group is created here: insert before the first later role.
      const wiringAt = ROLE_ORDER.indexOf("wiring");
      const at = groups.findIndex((g) => ROLE_ORDER.indexOf(g.role) > wiringAt);
      groups.splice(at === -1 ? groups.length : at, 0, { role: "wiring", files: unmatched });
    }
  }
  return groups.filter((g) => g.files.length > 0);
}

/** Resolve the `file`/`line` deep-link params against the PR's own paths (never trusted as selectors). */
export function resolveDeepLink(
  files: { path: string }[],
  fileParam: string | null,
  lineParam: string | null,
): { target: { path: string; line: number | null } | null; missing: boolean } {
  if (!fileParam) return { target: null, missing: false };
  const match = files.find((f) => f.path === fileParam);
  if (!match) return { target: null, missing: true };
  let line: number | null = null;
  if (lineParam && /^\d{1,7}$/.test(lineParam)) {
    const n = Number(lineParam);
    if (n > 0) line = n;
  }
  return { target: { path: match.path, line }, missing: false };
}
