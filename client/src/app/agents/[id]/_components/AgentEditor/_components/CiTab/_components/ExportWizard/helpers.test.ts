// Covers: S12 — AC-36 (zip entries equal previewed paths, edited workflow applied, Uint8Array), AC-10 (YAML check),
// AC-14/15 (trigger toggling, canonical order), dirty check.
import { describe, it, expect } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import type { CiFile } from "@devdigest/shared";
import { applyWorkflowEdit, buildZip, isDirty, toggleTrigger, yamlError, zipName } from "./helpers";

const FILES: CiFile[] = [
  { path: ".devdigest/agents/rev.yaml", contents: "name: Rev\n", editable: false },
  { path: ".devdigest/memory.jsonl", contents: "", editable: false },
  { path: ".github/workflows/devdigest-review-rev.yml", contents: "name: wf\n", editable: true },
];

describe("buildZip", () => {
  it("returns a Uint8Array whose entries equal the previewed paths, with the edited workflow (AC-36)", () => {
    const zip = buildZip(FILES, "edited: 1\n");
    // jsdom Blob/Buffer differences must not matter: it is a plain Uint8Array.
    expect(zip).toBeInstanceOf(Uint8Array);
    const out = unzipSync(zip);
    expect(Object.keys(out).sort()).toEqual(FILES.map((f) => f.path).sort());
    expect(strFromU8(out[".github/workflows/devdigest-review-rev.yml"]!)).toBe("edited: 1\n");
    expect(strFromU8(out[".devdigest/agents/rev.yaml"]!)).toBe("name: Rev\n");
  });

  it("zipName slugifies the agent name", () => {
    expect(zipName("Security Reviewer!")).toBe("devdigest-ci-security-reviewer.zip");
  });
});

describe("workflow edit helpers", () => {
  it("isDirty is true only when the text differs from generated", () => {
    expect(isDirty(FILES, null)).toBe(false);
    expect(isDirty(FILES, "name: wf\n")).toBe(false);
    expect(isDirty(FILES, "x: 1\n")).toBe(true);
  });

  it("applyWorkflowEdit replaces only the workflow file", () => {
    const out = applyWorkflowEdit(FILES, "x: 1\n");
    expect(out.map((f) => f.contents)).toEqual(["name: Rev\n", "", "x: 1\n"]);
  });

  it("yamlError returns null for valid and a message for invalid YAML", () => {
    expect(yamlError("a: 1\n")).toBeNull();
    expect(yamlError("a: [unclosed")).toEqual(expect.any(String));
  });
});

describe("toggleTrigger", () => {
  it("adds and removes while keeping canonical order", () => {
    expect(toggleTrigger(["opened", "synchronize"], "reopened")).toEqual(["opened", "synchronize", "reopened"]);
    expect(toggleTrigger(["synchronize"], "opened")).toEqual(["opened", "synchronize"]);
    expect(toggleTrigger(["opened"], "opened")).toEqual([]);
  });
});
