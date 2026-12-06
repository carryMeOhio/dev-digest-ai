import { describe, it, expect } from "vitest";
import { withSearchParam, withSearchParams } from "./search-params";

describe("withSearchParam", () => {
  it("sets a new key while keeping the others", () => {
    expect(withSearchParam("tab=diff", "trace", "r1")).toBe("tab=diff&trace=r1");
  });

  it("overwrites an existing key", () => {
    expect(withSearchParam("status=all&x=1", "status", "stale")).toBe("status=stale&x=1");
  });

  it("removes the key when value is null", () => {
    expect(withSearchParam("tab=diff&trace=r1", "trace", null)).toBe("tab=diff");
    expect(withSearchParam("trace=r1", "trace", null)).toBe("");
  });
});

describe("withSearchParams", () => {
  it("sets several keys, removes null ones and keeps the rest", () => {
    const out = withSearchParams("tab=overview&keep=1&line=9", { tab: "diff", file: "a.ts", line: null });
    const sp = new URLSearchParams(out);
    expect(sp.get("tab")).toBe("diff");
    expect(sp.get("file")).toBe("a.ts");
    expect(sp.get("keep")).toBe("1");
    expect(sp.has("line")).toBe(false);
  });
  it("encodes #, ? and spaces and round-trips them (EC-12)", () => {
    const out = withSearchParams("", { file: "dir/a b#c?d.ts" });
    expect(out).not.toMatch(/[#? ]/);
    expect(new URLSearchParams(out).get("file")).toBe("dir/a b#c?d.ts");
  });
});
