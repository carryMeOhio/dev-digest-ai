import { describe, it, expect } from "vitest";
import type { ContextDoc } from "@devdigest/shared";
import {
  orderRows,
  filterByPath,
  effectiveDocs,
  budgetPlan,
  displayTotal,
  attachedCount,
} from "./helpers";

const doc = (path: string, tokens: number | null = 10, status: ContextDoc["status"] = "ok"): ContextDoc => ({
  path,
  name: path.split("/").pop()!,
  dir: path.split("/").slice(0, -1).join("/"),
  category: "docs",
  size: 1,
  status,
  tokens,
  used_by: 0,
});

describe("project-context helpers", () => {
  it("orders attached rows by attachment order, then the rest by path; keeps missing (AC-20, AC-29)", () => {
    const docs = ["z.md", "a.md", "m.md", "b.md", "c.md", "d.md", "e.md"].map((p) => doc(p));
    const rows = orderRows(docs, ["m.md", "gone.md", "a.md"]);
    expect(rows.map((r) => r.path)).toEqual(["m.md", "gone.md", "a.md", "b.md", "c.md", "d.md", "e.md", "z.md"]);
    expect(rows[1]).toMatchObject({ doc: null, attached: true });
    expect(rows[3]!.attached).toBe(false);
  });

  it("filters case-insensitively by substring (AC-25)", () => {
    const rows = orderRows([doc("docs/API.md"), doc("specs/x.md")], []);
    expect(filterByPath(rows, "api").map((r) => r.path)).toEqual(["docs/API.md"]);
    expect(filterByPath(rows, "  ")).toHaveLength(2);
    expect(filterByPath(rows, "zzz")).toEqual([]);
  });

  it("effectiveDocs de-duplicates, direct first (AC-27)", () => {
    const out = effectiveDocs(
      ["specs/a.md"],
      [
        { path: "specs/a.md", skill_id: "s", skill_name: "S" },
        { path: "docs/b.md", skill_id: "s", skill_name: "S" },
      ],
    );
    expect(out).toEqual([
      { path: "specs/a.md", source: "agent" },
      { path: "docs/b.md", source: "skill", skillName: "S" },
    ]);
  });

  it("budgetPlan: 300 with 200/150/50 skips 150 and 50 (AC-28)", () => {
    const plan = budgetPlan(
      [
        { path: "a", tokens: 200 },
        { path: "b", tokens: 150 },
        { path: "c", tokens: 50 },
      ],
      300,
    );
    expect([...plan.skipped]).toEqual(["b", "c"]);
    expect(plan.over).toBe(true);
    expect(plan.docsTotal).toBe(400);
  });

  it("budgetPlan: exactly at budget is not over", () => {
    const plan = budgetPlan([{ path: "a", tokens: 150 }, { path: "b", tokens: 150 }], 300);
    expect(plan.over).toBe(false);
  });

  it("budgetPlan: null-token docs add nothing and are never skipped (AC-29)", () => {
    const plan = budgetPlan(
      [
        { path: "a", tokens: 100 },
        { path: "missing", tokens: null },
        { path: "b", tokens: 100 },
      ],
      300,
    );
    expect(plan.docsTotal).toBe(200);
    expect(plan.over).toBe(false);
    expect(plan.skipped.has("missing")).toBe(false);
  });

  it("displayTotal adds heading only when there is a doc (AC-26)", () => {
    expect(displayTotal(100, 5, 2)).toBe(105);
    expect(displayTotal(0, 5, 0)).toBe(0);
  });

  it("attachedCount counts only paths present in the repo (AC-24)", () => {
    expect(attachedCount(["a.md", "gone.md"], [doc("a.md"), doc("b.md")])).toBe(1);
  });
});
