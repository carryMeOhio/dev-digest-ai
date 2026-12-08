import { describe, it, expect } from "vitest";
import type { SmartDiff } from "@devdigest/shared";
import {
  anchorFindings,
  countFilesWithOpenFindings,
  fileHasOpenFindings,
  findingsByFile,
  groupFiles,
  isOpenFinding,
  lineSeverity,
  parseOrder,
  smartFileByPath,
  resolveDeepLink,
} from "./helpers";
import { mkFile, mkFinding, PATCH } from "./fixtures.test-data";

describe("parseOrder", () => {
  it("is smart when absent, empty or unknown; original only for 'original'", () => {
    expect(parseOrder(null)).toBe("smart");
    expect(parseOrder(undefined)).toBe("smart");
    expect(parseOrder("")).toBe("smart");
    expect(parseOrder("bogus")).toBe("smart");
    expect(parseOrder("original")).toBe("original");
  });
});

describe("anchorFindings", () => {
  it("anchors to an add row via end_line", () => {
    const f = mkFinding({ id: "a", start_line: 12, end_line: 13 });
    const { byLine, unanchored } = anchorFindings(PATCH, [f]);
    expect(byLine.get(13)).toEqual([f]);
    expect(byLine.has(12)).toBe(false);
    expect(unanchored).toEqual([]);
  });

  it("anchors to a context row", () => {
    const f = mkFinding({ id: "c", start_line: 14, end_line: 14 });
    expect(anchorFindings(PATCH, [f]).byLine.get(14)).toEqual([f]);
  });

  it("a line outside the patch is unanchored", () => {
    const f = mkFinding({ id: "d", start_line: 15, end_line: 15 });
    const { byLine, unanchored } = anchorFindings(PATCH, [f]);
    expect(byLine.size).toBe(0);
    expect(unanchored).toEqual([f]);
  });

  it("does not anchor to del rows (old-side numbers)", () => {
    const delOnly = "@@ -5,2 +5,1 @@\n-gone one\n-gone two\n keep";
    // rendered new-side lines: only 5 (ctx). Old numbers 5,6 of del rows must not count.
    const f6 = mkFinding({ id: "x", start_line: 6, end_line: 6 });
    expect(anchorFindings(delOnly, [f6]).unanchored).toEqual([f6]);
    const f5 = mkFinding({ id: "y", start_line: 5, end_line: 5 });
    expect(anchorFindings(delOnly, [f5]).byLine.get(5)).toEqual([f5]);
  });

  it("null / undefined / empty patch -> everything unanchored", () => {
    const f = mkFinding({ id: "n" });
    expect(anchorFindings(null, [f]).unanchored).toEqual([f]);
    expect(anchorFindings(undefined, [f]).unanchored).toEqual([f]);
    expect(anchorFindings("", [f]).byLine.size).toBe(0);
  });

  it("falls back to start_line when end_line is nullish", () => {
    const f = mkFinding({ id: "s", start_line: 11 });
    (f as { end_line: number | null }).end_line = null;
    expect(anchorFindings(PATCH, [f]).byLine.get(11)).toEqual([f]);
  });

  it("sorts by severity within a line bucket", () => {
    const w = mkFinding({ id: "w", severity: "WARNING", end_line: 12 });
    const c = mkFinding({ id: "c", severity: "CRITICAL", end_line: 12 });
    const s = mkFinding({ id: "s", severity: "SUGGESTION", end_line: 12 });
    expect(anchorFindings(PATCH, [s, w, c]).byLine.get(12)!.map((x) => x.id)).toEqual(["c", "w", "s"]);
  });

  it("keeps dismissed findings anchored (they still render)", () => {
    const f = mkFinding({ id: "dis", dismissed_at: "2026-01-01" });
    expect(anchorFindings(PATCH, [f]).byLine.get(12)).toEqual([f]);
  });
});

describe("lineSeverity", () => {
  it("returns null for no findings", () => {
    expect(lineSeverity([])).toBeNull();
  });
  it("picks the most severe open finding", () => {
    expect(
      lineSeverity([
        mkFinding({ id: "1", severity: "SUGGESTION" }),
        mkFinding({ id: "2", severity: "CRITICAL" }),
      ]),
    ).toBe("CRITICAL");
  });
  it("open findings win over a more severe dismissed one", () => {
    expect(
      lineSeverity([
        mkFinding({ id: "1", severity: "CRITICAL", dismissed_at: "x" }),
        mkFinding({ id: "2", severity: "SUGGESTION" }),
      ]),
    ).toBe("SUGGESTION");
  });
  it("falls back to dismissed ones when all are dismissed", () => {
    expect(
      lineSeverity([
        mkFinding({ id: "1", severity: "WARNING", dismissed_at: "x" }),
        mkFinding({ id: "2", severity: "CRITICAL", dismissed_at: "x" }),
      ]),
    ).toBe("CRITICAL");
  });
});

describe("open-finding counts", () => {
  const open = mkFinding({ id: "o", file: "a.ts" });
  const dismissed = mkFinding({ id: "d", file: "b.ts", dismissed_at: "x" });
  const mixed = mkFinding({ id: "m", file: "c.ts", dismissed_at: "x" });
  const mixedOpen = mkFinding({ id: "m2", file: "c.ts" });
  const byFile = findingsByFile([open, dismissed, mixed, mixedOpen]);

  it("findingsByFile groups by path", () => {
    expect(byFile.get("c.ts")).toHaveLength(2);
    expect(byFile.get("a.ts")).toEqual([open]);
  });
  it("isOpenFinding / fileHasOpenFindings", () => {
    expect(isOpenFinding(open)).toBe(true);
    expect(isOpenFinding(dismissed)).toBe(false);
    expect(fileHasOpenFindings(undefined)).toBe(false);
    expect(fileHasOpenFindings([])).toBe(false);
    expect(fileHasOpenFindings([dismissed])).toBe(false);
    expect(fileHasOpenFindings([mixed, mixedOpen])).toBe(true);
  });
  it("countFilesWithOpenFindings excludes dismissed-only and finding-less files", () => {
    const files = ["a.ts", "b.ts", "c.ts", "d.ts"].map((p) => mkFile(p));
    expect(countFilesWithOpenFindings(files, byFile)).toBe(2);
  });
});

const smart = (groups: SmartDiff["groups"]): SmartDiff => ({
  groups,
  split_suggestion: { too_big: false, total_lines: 0, proposed_splits: [] },
});
const sf = (path: string) => ({
  path,
  pseudocode_summary: null,
  additions: 1,
  deletions: 0,
  finding_lines: [],
});

describe("groupFiles", () => {
  it("resolves server order to real file objects", () => {
    const files = [mkFile("b.ts"), mkFile("a.ts")];
    const g = groupFiles(smart([{ role: "core", files: [sf("a.ts"), sf("b.ts")] }]), files);
    expect(g).toHaveLength(1);
    expect(g[0]!.files.map((f) => f.path)).toEqual(["a.ts", "b.ts"]);
    expect(g[0]!.files[0]).toBe(files[1]);
  });

  it("drops unknown server paths and groups that end up empty", () => {
    const g = groupFiles(
      smart([
        { role: "core", files: [sf("ghost.ts")] },
        { role: "wiring", files: [sf("a.md"), sf("ghost2.md")] },
      ]),
      [mkFile("a.md")],
    );
    expect(g.map((x) => x.role)).toEqual(["wiring"]);
    expect(g[0]!.files.map((f) => f.path)).toEqual(["a.md"]);
  });

  it("appends unmatched files to an existing wiring group", () => {
    const g = groupFiles(
      smart([
        { role: "core", files: [sf("a.ts")] },
        { role: "wiring", files: [sf("w.md")] },
      ]),
      [mkFile("a.ts"), mkFile("w.md"), mkFile("new.ts")],
    );
    expect(g.find((x) => x.role === "wiring")!.files.map((f) => f.path)).toEqual(["w.md", "new.ts"]);
  });

  it("creates a wiring group when missing, between core and boilerplate", () => {
    const g = groupFiles(
      smart([
        { role: "core", files: [sf("a.ts")] },
        { role: "boilerplate", files: [sf("yarn.lock")] },
      ]),
      [mkFile("a.ts"), mkFile("yarn.lock"), mkFile("extra.ts")],
    );
    expect(g.map((x) => x.role)).toEqual(["core", "wiring", "boilerplate"]);
    expect(g[1]!.files.map((f) => f.path)).toEqual(["extra.ts"]);
  });

  it("creates a wiring group at the end when there is no boilerplate", () => {
    const g = groupFiles(smart([{ role: "core", files: [sf("a.ts")] }]), [mkFile("a.ts"), mkFile("x.ts")]);
    expect(g.map((x) => x.role)).toEqual(["core", "wiring"]);
  });

  it("with an empty server response, all files land in wiring", () => {
    const g = groupFiles(smart([]), [mkFile("a.ts")]);
    expect(g.map((x) => x.role)).toEqual(["wiring"]);
  });

  it("does not place a file twice", () => {
    const g = groupFiles(
      smart([
        { role: "core", files: [sf("a.ts")] },
        { role: "wiring", files: [sf("a.ts")] },
      ]),
      [mkFile("a.ts")],
    );
    expect(g.flatMap((x) => x.files)).toHaveLength(1);
  });
});

describe("resolveDeepLink (AC-47, AC-49, AC-51)", () => {
  const files = [{ path: "src/config.ts" }, { path: "src/a b#c.ts" }];
  it("no file param -> no target, nothing missing", () => {
    expect(resolveDeepLink(files, null, "5")).toEqual({ target: null, missing: false });
  });
  it("exact path match with a valid line", () => {
    expect(resolveDeepLink(files, "src/config.ts", "12")).toEqual({
      target: { path: "src/config.ts", line: 12 },
      missing: false,
    });
    expect(resolveDeepLink(files, "src/a b#c.ts", null).target?.path).toBe("src/a b#c.ts");
  });
  it("rejects malformed lines but keeps the file target", () => {
    for (const bad of ["0", "-3", "1.5", "abc", "12345678", "", "1e3"]) {
      expect(resolveDeepLink(files, "src/config.ts", bad).target?.line).toBeNull();
    }
  });
  it("unknown, selector-breaking and traversal values are missing, never throw", () => {
    for (const bad of ["src/ghost.ts", 'x"] , [data-x="', "../etc/passwd", "src/config.ts/", "SRC/CONFIG.TS"]) {
      expect(resolveDeepLink(files, bad, "1")).toEqual({ target: null, missing: true });
    }
  });
});

describe("smartFileByPath", () => {
  it("indexes files across groups; empty for undefined", () => {
    expect(smartFileByPath(undefined).size).toBe(0);
    const m = smartFileByPath(
      smart([
        { role: "core", files: [sf("a.ts")] },
        { role: "wiring", files: [sf("b.md")] },
      ]),
    );
    expect([...m.keys()]).toEqual(["a.ts", "b.md"]);
  });
});
