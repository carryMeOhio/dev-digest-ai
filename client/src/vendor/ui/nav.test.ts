import { describe, it, expect } from "vitest";
import { NAV } from "./nav";
import { activeKeyFor } from "@/components/app-shell/helpers";

describe("sidebar nav: Project Context (AC-18)", () => {
  it("is in the WORKSPACE group after Pull Requests, linking to the repo context route", () => {
    const ws = NAV.find((g) => g.section === "WORKSPACE")!;
    const keys = ws.items.map((i) => i.key);
    expect(keys.indexOf("context")).toBe(keys.indexOf("pulls") + 1);
    const item = ws.items.find((i) => i.key === "context")!;
    expect(item.label).toBe("Project Context");
    expect(item.href.replace(":repoId", "r1")).toBe("/repos/r1/context");
  });

  it("AC-68: Eval Dashboard is in SKILLS LAB, links to /eval and is active on /eval routes", () => {
    const g = NAV.find((x) => x.section === "SKILLS LAB")!;
    const item = g.items.find((i) => i.key === "eval")!;
    expect(item.label).toBe("Eval Dashboard");
    expect(item.href).toBe("/eval");
    expect(activeKeyFor("/eval")).toBe("eval");
    expect(activeKeyFor("/eval/agent-1")).toBe("eval");
  });

  it("AC-85: GLOBAL section has a Multi-Agent Review item at /multi-agent, active on every /multi-agent path", () => {
    const g = NAV.find((x) => x.section === "GLOBAL")!;
    const item = g.items.find((i) => i.href === "/multi-agent")!;
    expect(item).toBeDefined();
    expect(item.label).toBe("Multi-Agent Review");
    // would fail if the item were not highlighted on the results or configure routes
    expect(activeKeyFor("/multi-agent")).toBe(item.key);
    expect(activeKeyFor("/multi-agent/x")).toBe(item.key);
  });

  it("CI Runs is in SKILLS LAB after Eval Dashboard, links to /ci-runs and is active there", () => {
    const g = NAV.find((x) => x.section === "SKILLS LAB")!;
    const keys = g.items.map((i) => i.key);
    // Sidebar must expose the CI Runs page right after Eval Dashboard.
    expect(keys.indexOf("ci-runs")).toBe(keys.indexOf("eval") + 1);
    const item = g.items.find((i) => i.key === "ci-runs")!;
    expect(item.label).toBe("CI Runs");
    expect(item.href).toBe("/ci-runs");
    expect(activeKeyFor("/ci-runs")).toBe("ci-runs");
  });

  it("highlights the item on the context route", () => {
    expect(activeKeyFor("/repos/r1/context")).toBe("context");
  });
});
