import { describe, it, expect } from "vitest";
import mermaid from "mermaid";
import { buildBlastMermaid } from "./helpers";

/** Pins that escaped, repo-derived labels still parse under the installed mermaid. */
describe("buildBlastMermaid -> mermaid.parse", () => {
  const nasty = [
    'x"];click n0 call alert(1)',
    "<img src=x onerror=alert(1)>",
    "a|b`c#d &amp; \n new\nline",
    "GET /users/:id/<script>",
    "\\ %% comment {braces} (parens) [brackets]",
  ];

  it("parses a diagram whose labels are hostile", async () => {
    const src = buildBlastMermaid([
      {
        symbol: nasty[0]!,
        callers: nasty.map((n, i) => ({ name: n, file: `src/${n}.ts`, line: i + 1 })),
        endpoints_affected: nasty,
        crons_affected: nasty,
      },
    ]);
    await expect(mermaid.parse(src, { suppressErrors: false })).resolves.toBeTruthy();
    expect(src.split("\n").some((l) => /^\s*click\b/.test(l))).toBe(false);
  });

  it("parses a minimal diagram", async () => {
    const src = buildBlastMermaid([
      { symbol: "alpha", callers: [{ name: "r", file: "a.ts", line: 1 }], endpoints_affected: [], crons_affected: [] },
    ]);
    await expect(mermaid.parse(src)).resolves.toBeTruthy();
  });
});
