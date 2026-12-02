import { describe, it, expect } from "vitest";
import type { DownstreamImpact } from "@devdigest/shared";
import { buildBlastMermaid, escapeMermaidLabel, indexNotice } from "./helpers";

describe("escapeMermaidLabel", () => {
  it("escapes structural characters, # first", () => {
    expect(escapeMermaidLabel('a"b<c>d`e#f|g')).toBe("a#quot;b#lt;c#gt;d#96;e#35;f#124;g");
  });

  it("neutralises an injection-style label", () => {
    const out = escapeMermaidLabel('x"]\n  click n0 call alert(1)\n  n1["<img src=x onerror=alert(1)>');
    expect(out).not.toMatch(/["<>`|\n]/);
    expect(out).not.toContain("]\n");
  });

  it("collapses newlines and control characters", () => {
    expect(escapeMermaidLabel("a\nb\r\nc\u0000d")).toBe("a b c d");
  });

  it("caps the length and never cuts an entity in half", () => {
    const out = escapeMermaidLabel("<".repeat(100), 10);
    expect(out).toBe(`${"#lt;".repeat(9)}…`);
  });
});

const D = (over: Partial<DownstreamImpact> = {}): DownstreamImpact => ({
  symbol: "alpha",
  callers: [{ name: "route", file: "src/r.ts", line: 4 }],
  endpoints_affected: ["GET /x"],
  crons_affected: ["nightly"],
  ...over,
});

describe("buildBlastMermaid", () => {
  it("returns empty text for no downstream", () => {
    expect(buildBlastMermaid([])).toBe("");
  });

  it("builds a flowchart with generated ids and quoted labels", () => {
    const src = buildBlastMermaid([D()]);
    expect(src.split("\n")).toEqual([
      "flowchart LR",
      'n0["alpha"]',
      'n1("route src/r.ts:4")',
      "n0 --> n1",
      'n2(["GET /x"])',
      "n0 -.-> n2",
      'n3(["nightly"])',
      "n0 -.-> n3",
    ]);
  });

  it("deduplicates shared endpoint nodes across symbols", () => {
    const src = buildBlastMermaid([D(), D({ symbol: "beta", callers: [], crons_affected: [] })]);
    expect(src.match(/GET \/x/g)).toHaveLength(1);
    expect(src).toContain("n4 -.-> n2");
  });

  it("caps the node count and never references a missing node", () => {
    const many = D({
      callers: Array.from({ length: 10 }, (_, i) => ({ name: `c${i}`, file: "f.ts", line: i })),
      endpoints_affected: [],
      crons_affected: [],
    });
    const src = buildBlastMermaid([many], 4);
    const defs = src.split("\n").filter((l) => /^n\d+[[(]/.test(l));
    expect(defs).toHaveLength(4);
    const ids = new Set(defs.map((l) => l.match(/^(n\d+)/)![1]));
    for (const m of src.matchAll(/(n\d+) -(?:\.)?->? (n\d+)/g)) {
      expect(ids.has(m[1]!) && ids.has(m[2]!)).toBe(true);
    }
  });

  it("escapes repo-derived text in every label", () => {
    const src = buildBlastMermaid([D({ symbol: 'x"];evil', endpoints_affected: ["GET /<b>"] })]);
    expect(src).not.toContain('x"];evil');
    expect(src).toContain("x#quot;];evil");
    expect(src).toContain("GET /#lt;b#gt;");
  });
});

describe("indexNotice", () => {
  const ok = { degraded: false, reason: null };
  it("is null for a full, non-degraded index", () => {
    expect(indexNotice({ state: { status: "full" }, ...ok })).toBeNull();
  });
  it("is null while index state is unknown and blast is fine", () => {
    expect(indexNotice({ state: undefined, ...ok })).toBeNull();
  });
  it("partial", () => {
    expect(indexNotice({ state: { status: "partial" }, ...ok })).toBe("partial");
  });
  it("failed", () => {
    expect(indexNotice({ state: { status: "failed" }, degraded: true, reason: "no_data" })).toBe("failed");
  });
  it("unindexed: degraded index-state with no_data", () => {
    expect(
      indexNotice({ state: { status: "degraded", degradedReason: "no_data" }, degraded: true, reason: "no_data" }),
    ).toBe("unindexed");
  });
  it("unindexed: no index-state yet but blast says no_data", () => {
    expect(indexNotice({ state: undefined, degraded: true, reason: "no_data" })).toBe("unindexed");
  });
  it("degraded: degraded for another reason", () => {
    expect(indexNotice({ state: { status: "degraded", degradedReason: "repo_too_large" }, ...ok })).toBe("degraded");
    expect(indexNotice({ state: { status: "full" }, degraded: true, reason: "index_partial" })).toBe("degraded");
  });
  it("disabled: flag_off from index-state or blast", () => {
    expect(indexNotice({ state: { status: "degraded", degradedReason: "flag_off" }, ...ok })).toBe("disabled");
    expect(indexNotice({ state: undefined, degraded: true, reason: "flag_off" })).toBe("disabled");
  });
});
