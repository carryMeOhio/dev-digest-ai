import { describe, it, expect } from "vitest";
import { confidenceTone, sourceLabel } from "./helpers";

describe("confidenceTone", () => {
  it("maps levels to green / amber / grey", () => {
    expect(confidenceTone("high").color).toBe("var(--ok)");
    expect(confidenceTone("medium").color).toBe("var(--warn)");
    expect(confidenceTone("low").color).toBe("var(--text-secondary)");
  });
});

describe("sourceLabel", () => {
  it("labels description, title and issue kinds", () => {
    expect(sourceLabel({ kind: "description", ref: "PR description", fetched: true })).toBe("description");
    expect(sourceLabel({ kind: "title", ref: "PR title", fetched: true })).toBe("title");
    expect(sourceLabel({ kind: "issue", ref: "#471", fetched: true })).toBe("issue #471");
  });

  it("uses the ref for docs and other kinds", () => {
    expect(sourceLabel({ kind: "doc", ref: "docs/plans/rate-limit.md", fetched: true })).toBe(
      "docs/plans/rate-limit.md",
    );
    expect(sourceLabel({ kind: "jira", ref: "ABC-12", fetched: false })).toBe("ABC-12");
  });
});
