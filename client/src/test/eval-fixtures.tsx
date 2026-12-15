// Shared fixtures and render helper for the eval UI tests.
import React from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { EvalCase, EvalCompare, EvalRunSummary } from "@devdigest/shared";
import evalMessages from "../../messages/en/eval.json";

export function renderEval(ui: React.ReactElement): ReturnType<typeof render> {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ eval: evalMessages }}>
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

export function mkCase(over: Partial<EvalCase> = {}): EvalCase {
  return {
    id: "c1",
    owner_kind: "agent",
    owner_id: "ag1",
    name: "stripe-key-leak",
    kind: "must_find",
    status: "confirmed",
    version: 1,
    input_diff: "diff --git a/src/a.ts b/src/a.ts\n+const k = 1;",
    input_files: ["src/a.ts"],
    input_meta: { repo: "acme/api", pr_number: 482, title: "Add stripe", head_sha: "abc1234" },
    expectations: [
      { file: "src/a.ts", start_line: 2, end_line: 2, severity: "CRITICAL", category: "security", title: "Key" },
    ],
    notes: null,
    source_finding_id: "f1",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    latest_result: null,
    ...over,
  };
}

export function latest(over: Partial<NonNullable<EvalCase["latest_result"]>> = {}): NonNullable<EvalCase["latest_result"]> {
  return {
    run_id: "r1",
    ran_at: "2026-01-02T00:00:00Z",
    pass: true,
    error: null,
    expected_count: 1,
    got_count: 1,
    first_failure: null,
    ...over,
  };
}

export function mkRun(over: Partial<EvalRunSummary> = {}): EvalRunSummary {
  return {
    id: "run1",
    agent_id: "ag1",
    agent_name: "Security Reviewer",
    status: "completed",
    scope: "full",
    provider: "openai",
    model: "gpt-4.1",
    agent_version: 7,
    prompt_hash: "abcdef1234567890",
    dataset_version: "1234567fedcba",
    case_count: 20,
    cases_done: 20,
    recall: 0.82,
    precision: 0.9,
    citation_accuracy: 1,
    invalid_citations: 0,
    passed: 16,
    total: 20,
    cost_usd: 0.23,
    duration_ms: 1000,
    started_at: "2026-06-10T10:00:00Z",
    finished_at: "2026-06-10T10:01:00Z",
    error: null,
    ...over,
  };
}

export function mkCompare(over: Partial<EvalCompare> = {}): EvalCompare {
  const a = mkRun({ id: "a", recall: 0.78 });
  const b = mkRun({ id: "b", recall: 0.82 });
  return {
    a,
    b,
    deltas: { recall: 0.04, precision: 0, citation_accuracy: 0, invalid_citations: 0, pass_rate: 0, cost_usd: 0 },
    prompt_diff: [
      { op: " ", text: "same line" },
      { op: "-", text: "old line" },
      { op: "+", text: "new line" },
    ],
    provider_change: null,
    model_change: null,
    skills: { added: [], removed: [], changed: [] },
    same_dataset: true,
    ...over,
  };
}
