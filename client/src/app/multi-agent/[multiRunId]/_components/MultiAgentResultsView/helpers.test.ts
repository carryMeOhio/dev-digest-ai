// Covers: results-page pure derivations: parseView, sortColumnFindings, activeRunIds, latestMessages, finishedRunIds,
// elapsedSeconds, selectedColumn, visibleGroups (AC-81), waitingCount (AC-84), statusKey.
import { describe, it, expect } from "vitest";
import type { AgentColumn, FindingGroup, FindingRecord, RunEvent } from "@devdigest/shared";
import {
  isActiveStatus, parseView, sortColumnFindings, activeRunIds, latestMessages, finishedRunIds,
  elapsedSeconds, selectedColumn, visibleGroups, waitingCount, statusKey,
} from "./helpers";

const col = (run_id: string, status: AgentColumn["status"]) => ({ run_id, status }) as unknown as AgentColumn;
const fnd = (severity: string, file: string, start_line: number) =>
  ({ severity, file, start_line }) as unknown as FindingRecord;
const ev = (runId: string, kind: string, msg = "") => ({ runId, kind, msg }) as unknown as RunEvent;

describe("status helpers", () => {
  it("queued and running are active; done, failed, cancelled are not", () => {
    // would fail if failed/cancelled columns kept the page polling
    expect(["queued", "running", "done", "failed", "cancelled"].map((s) => isActiveStatus(s as never)))
      .toEqual([true, true, false, false, false]);
  });
  it("statusKey is null for done and the status otherwise", () => {
    expect(statusKey("done")).toBeNull();
    expect(statusKey("failed")).toBe("failed");
    expect(statusKey("queued")).toBe("queued");
  });
  it("activeRunIds and waitingCount count only queued/running columns (AC-84)", () => {
    const cols = [col("a", "running"), col("b", "done"), col("c", "queued"), col("d", "failed")];
    expect(activeRunIds(cols)).toEqual(["a", "c"]);
    expect(waitingCount(cols)).toBe(2);
  });
});

describe("parseView", () => {
  it("accepts columns and tabs, falls back to columns", () => {
    expect(parseView("tabs")).toBe("tabs");
    expect(parseView("columns")).toBe("columns");
    expect(parseView("bogus")).toBe("columns");
    expect(parseView(null)).toBe("columns");
    expect(parseView(undefined)).toBe("columns");
  });
});

describe("sortColumnFindings", () => {
  it("sorts severity high-first, then file, then start line, without mutating input", () => {
    // would fail if sorting by file first or ascending severity
    const input = [fnd("SUGGESTION", "a.ts", 1), fnd("CRITICAL", "z.ts", 9), fnd("CRITICAL", "b.ts", 20),
      fnd("CRITICAL", "b.ts", 3), fnd("WARNING", "a.ts", 2)];
    const out = sortColumnFindings(input);
    expect(out.map((f) => `${f.severity}:${f.file}:${f.start_line}`)).toEqual([
      "CRITICAL:b.ts:3", "CRITICAL:b.ts:20", "CRITICAL:z.ts:9", "WARNING:a.ts:2", "SUGGESTION:a.ts:1",
    ]);
    expect(input[0]?.severity).toBe("SUGGESTION");
  });
});

describe("events", () => {
  it("latestMessages keeps the last non-empty message per wanted run only", () => {
    // would fail if unrelated runs leaked in or an empty msg overwrote a real one
    const out = latestMessages(
      [ev("a", "log", "one"), ev("b", "log", "other"), ev("a", "log", "two"), ev("a", "log", "")],
      ["a"],
    );
    expect(out).toEqual({ a: "two" });
  });
  it("finishedRunIds returns runs with result or error events only", () => {
    expect(finishedRunIds([ev("a", "log"), ev("b", "result"), ev("c", "error")])).toEqual(["b", "c"]);
  });
});

describe("elapsedSeconds", () => {
  const now = Date.parse("2026-06-01T12:00:10Z");
  it("floors whole seconds since start", () => {
    expect(elapsedSeconds("2026-06-01T12:00:00.400Z", now)).toBe(9);
  });
  it("is 0 for null, invalid, or future start", () => {
    expect(elapsedSeconds(null, now)).toBe(0);
    expect(elapsedSeconds("nope", now)).toBe(0);
    expect(elapsedSeconds("2026-06-01T12:01:00Z", now)).toBe(0);
  });
});

describe("selectedColumn", () => {
  const cols = [col("a", "done"), col("b", "done")];
  it("returns the ?agent column, else the first, else null", () => {
    expect(selectedColumn(cols, "b")?.run_id).toBe("b");
    expect(selectedColumn(cols, "zzz")?.run_id).toBe("a");
    expect(selectedColumn(cols, null)?.run_id).toBe("a");
    expect(selectedColumn([], "a")).toBeNull();
  });
});

describe("visibleGroups", () => {
  const groups = [{ conflict: true }, { conflict: false }] as unknown as FindingGroup[];
  it("filters to conflicts only when the toggle is on (AC-81)", () => {
    // would fail if the toggle were ignored
    expect(visibleGroups(groups, true)).toHaveLength(1);
    expect(visibleGroups(groups, true)[0]?.conflict).toBe(true);
    expect(visibleGroups(groups, false)).toHaveLength(2);
  });
});
