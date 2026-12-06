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

  it("highlights the item on the context route", () => {
    expect(activeKeyFor("/repos/r1/context")).toBe("context");
  });
});
