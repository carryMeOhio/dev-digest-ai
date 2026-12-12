import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { LLMProvider, StructuredRequest, StructuredResult } from '@devdigest/shared';
import { MockLLMProvider } from '../../../src/adapters/mocks.js';
import {
  buildSummaryMessages,
  summarizePullRequest,
  PrSummarySchema,
  type PullRequestInput,
} from './pr-summary.js';

const FIXED_NOW = '2026-01-15T12:00:00.000Z';

function makePr(over: Partial<PullRequestInput> = {}): PullRequestInput {
  return {
    title: 'Add retry to webhook sender',
    body: 'Retries failed deliveries with backoff.',
    diff: '@@ -1,2 +1,3 @@\n+retry()',
    ...over,
  };
}

function fixture(over: Partial<{ headline: string; risk: 'low' | 'medium' | 'high'; highlights: string[] }> = {}) {
  return {
    headline: 'Adds webhook retries',
    risk: 'medium' as const,
    highlights: ['Retry with backoff', 'New config flag'],
    ...over,
  };
}

/** Inline LLMProvider stub for behaviours MockLLMProvider can't express (null cost, failure). */
function stubLLM(
  impl: (req: StructuredRequest<unknown>) => Promise<StructuredResult<unknown>>,
): LLMProvider {
  return {
    id: 'openai',
    listModels: async () => [],
    complete: async () => {
      throw new Error('complete() not expected');
    },
    completeStructured: impl as LLMProvider['completeStructured'],
    embed: async () => [],
  } as LLMProvider;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(FIXED_NOW));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('buildSummaryMessages', () => {
  it('builds a system instruction and a user message with title, body and diff', () => {
    const msgs = buildSummaryMessages(makePr());

    // Exactly one system prompt followed by one user message.
    expect(msgs.map((m) => m.role)).toEqual(['system', 'user']);

    // The system prompt asks for a JSON-only reviewer summary.
    expect(msgs[0]!.content).toContain('JSON only');

    // The user message carries the title, body and the full (short) diff verbatim.
    expect(msgs[1]!.content).toBe(
      'Title: Add retry to webhook sender\n\nRetries failed deliveries with backoff.\n\n@@ -1,2 +1,3 @@\n+retry()',
    );
  });

  it('keeps a diff of exactly 20,000 chars untouched', () => {
    const diff = 'a'.repeat(20_000);
    const user = buildSummaryMessages(makePr({ diff }))[1]!.content;

    // A diff at the limit is not truncated and gets no truncation marker.
    expect(user.endsWith(diff)).toBe(true);
    expect(user).not.toContain('[diff truncated]');
  });

  it('truncates a diff longer than 20,000 chars and marks it', () => {
    const diff = 'a'.repeat(20_000) + 'TAIL_BEYOND_LIMIT';
    const user = buildSummaryMessages(makePr({ diff }))[1]!.content;

    // Content beyond the limit is dropped so the prompt stays bounded.
    expect(user).not.toContain('TAIL_BEYOND_LIMIT');

    // The model is told the diff was cut, right after the first 20,000 chars.
    expect(user.endsWith(`${'a'.repeat(20_000)}\n[diff truncated]`)).toBe(true);
  });
});

describe('summarizePullRequest', () => {
  it('sends a deterministic structured request with the pr_summary schema', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture() });
    const pr = makePr();

    await summarizePullRequest(llm, pr);

    // Exactly one structured LLM call is made per summary.
    expect(llm.calls).toHaveLength(1);
    expect(llm.calls[0]!.method).toBe('completeStructured');

    // Default model, temperature 0, the named schema and the built messages are sent.
    const req = llm.calls[0]!.req as StructuredRequest<unknown>;
    expect(req).toEqual(
      expect.objectContaining({
        model: 'gpt-4.1',
        schemaName: 'pr_summary',
        schema: PrSummarySchema,
        temperature: 0,
        messages: buildSummaryMessages(pr),
      }),
    );
  });

  it('forwards an explicit model override', async () => {
    const llm = new MockLLMProvider('anthropic', { structured: fixture() });

    await summarizePullRequest(llm, makePr(), 'claude-x');

    // A caller-supplied model replaces the default.
    expect((llm.calls[0]!.req as StructuredRequest<unknown>).model).toBe('claude-x');
  });

  it('maps the model output into a PrSummary with cost and a timestamp', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture({ risk: 'high' }) });

    const summary = await summarizePullRequest(llm, makePr());

    // Headline, risk and highlights come from the structured output.
    expect(summary.headline).toBe('Adds webhook retries');
    expect(summary.risk).toBe('high');
    expect(summary.highlights).toEqual(['Retry with backoff', 'New config flag']);

    // Cost is passed through from the provider result (mock reports 0.001).
    expect(summary.costUsd).toBe(0.001);

    // generatedAt is the current time as an ISO string (pinned by the fixed clock).
    expect(summary.generatedAt).toBe(FIXED_NOW);
  });

  it('trims, de-duplicates, drops blank highlights and keeps at most three', async () => {
    const llm = new MockLLMProvider('openai', {
      structured: fixture({
        highlights: ['  one ', 'one', '', '   ', 'two', 'three', 'four'],
      }),
    });

    const summary = await summarizePullRequest(llm, makePr());

    // Whitespace is trimmed, duplicates after trimming collapse, blanks vanish, order kept, cap is 3.
    expect(summary.highlights).toEqual(['one', 'two', 'three']);
  });

  it('returns an empty highlights list when the model gives none', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture({ highlights: [] }) });

    const summary = await summarizePullRequest(llm, makePr());

    // No highlights from the model means none in the summary, not an error.
    expect(summary.highlights).toEqual([]);
  });

  it('trims the headline and keeps one of exactly 80 chars intact', async () => {
    const eighty = 'h'.repeat(80);
    const llm = new MockLLMProvider('openai', { structured: fixture({ headline: `  ${eighty}  ` }) });

    const summary = await summarizePullRequest(llm, makePr());

    // Surrounding whitespace is removed and an 80-char headline is not shortened.
    expect(summary.headline).toBe(eighty);
  });

  it('truncates a headline longer than 80 chars to 80 with an ellipsis', async () => {
    const long = 'x'.repeat(77) + 'OVERFLOW';
    const llm = new MockLLMProvider('openai', { structured: fixture({ headline: long }) });

    const summary = await summarizePullRequest(llm, makePr());

    // Long headlines are cut to 77 chars plus "..." so the total is exactly 80.
    expect(summary.headline).toBe(`${'x'.repeat(77)}...`);
    expect(summary.headline).toHaveLength(80);
  });

  it('passes through a null cost when the provider cannot price the call', async () => {
    const llm = stubLLM(async (req) => ({
      data: req.schema.parse(fixture()),
      model: req.model,
      tokensIn: 1,
      tokensOut: 1,
      costUsd: null,
      raw: '{}',
      attempts: 1,
    }));

    const summary = await summarizePullRequest(llm, makePr());

    // Unknown cost stays null rather than being coerced to 0.
    expect(summary.costUsd).toBeNull();
  });

  it('rejects when the LLM output does not match the schema', async () => {
    // risk 'critical' is outside the enum, so the mock's schema validation must fail.
    const llm = new MockLLMProvider('openai', { structured: { ...fixture(), risk: 'critical' } });

    // Invalid model output surfaces as an error instead of a malformed summary.
    await expect(summarizePullRequest(llm, makePr())).rejects.toThrow(/fixture failed schema/);
  });

  it('propagates a provider failure', async () => {
    const llm = stubLLM(async () => {
      throw new Error('provider down');
    });

    // Provider errors are not swallowed.
    await expect(summarizePullRequest(llm, makePr())).rejects.toThrow('provider down');
  });
});
