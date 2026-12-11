import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StructuredRequest, StructuredResult } from '@devdigest/shared';
import { MockLLMProvider } from '../../../src/adapters/mocks.js';
import {
  PrSummarySchema,
  buildSummaryMessages,
  summarizePullRequest,
  type PullRequestInput,
} from './pr-summary.js';

const FIXED_NOW = new Date('2026-01-15T10:00:00.000Z');

const pr: PullRequestInput = {
  title: 'Add retry to webhook sender',
  body: 'Retries failed deliveries with backoff.',
  diff: 'diff --git a/x.ts b/x.ts\n+retry()',
};

function mockWith(structured: unknown): MockLLMProvider {
  return new MockLLMProvider('openai', { structured });
}

describe('buildSummaryMessages', () => {
  it('returns a system prompt and a user message with title, body and diff', () => {
    const msgs = buildSummaryMessages(pr);

    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toEqual({
      role: 'system',
      content: 'Summarize the pull request for a reviewer. Respond with JSON only.',
    });
    expect(msgs[1]).toEqual({
      role: 'user',
      content: `Title: ${pr.title}\n\n${pr.body}\n\n${pr.diff}`,
    });
  });

  it('keeps a diff of exactly 20000 chars untouched', () => {
    const diff = 'a'.repeat(20_000);
    const user = buildSummaryMessages({ ...pr, diff })[1]!.content;

    expect(user.endsWith(diff)).toBe(true);
    expect(user).not.toContain('[diff truncated]');
  });

  it('truncates a diff longer than 20000 chars and appends a marker', () => {
    const diff = 'a'.repeat(20_000) + 'OVERFLOW';
    const user = buildSummaryMessages({ ...pr, diff })[1]!.content;

    expect(user).not.toContain('OVERFLOW');
    expect(user.endsWith(`${'a'.repeat(20_000)}\n[diff truncated]`)).toBe(true);
  });
});

describe('summarizePullRequest', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends the structured request with default model, schema and temperature 0', async () => {
    const llm = mockWith({ headline: 'Adds retry', risk: 'low', highlights: ['retry'] });

    await summarizePullRequest(llm, pr);

    expect(llm.calls).toHaveLength(1);
    expect(llm.calls[0]!.method).toBe('completeStructured');
    const req = llm.calls[0]!.req as StructuredRequest<unknown>;
    expect(req.model).toBe('gpt-4.1');
    expect(req.schemaName).toBe('pr_summary');
    expect(req.schema).toBe(PrSummarySchema);
    expect(req.temperature).toBe(0);
    expect(req.messages).toEqual(buildSummaryMessages(pr));
  });

  it('passes a custom model through', async () => {
    const llm = mockWith({ headline: 'h', risk: 'low', highlights: [] });

    await summarizePullRequest(llm, pr, 'claude-x');

    expect((llm.calls[0]!.req as StructuredRequest<unknown>).model).toBe('claude-x');
  });

  it('maps the LLM output into a PrSummary with cost and a timestamp', async () => {
    const llm = mockWith({ headline: 'Adds retry', risk: 'medium', highlights: ['a', 'b'] });

    const out = await summarizePullRequest(llm, pr);

    expect(out).toEqual({
      headline: 'Adds retry',
      risk: 'medium',
      highlights: ['a', 'b'],
      costUsd: 0.001,
      generatedAt: FIXED_NOW.toISOString(),
    });
  });

  it('trims, drops blanks, de-duplicates and caps highlights at 3', async () => {
    const llm = mockWith({
      headline: 'h',
      risk: 'high',
      highlights: ['  one ', 'one', '', '   ', 'two', 'three', 'four'],
    });

    const out = await summarizePullRequest(llm, pr);

    expect(out.highlights).toEqual(['one', 'two', 'three']);
  });

  it('trims the headline and keeps one of exactly 80 chars as is', async () => {
    const headline = 'x'.repeat(80);
    const llm = mockWith({ headline: `  ${headline}  `, risk: 'low', highlights: [] });

    const out = await summarizePullRequest(llm, pr);

    expect(out.headline).toBe(headline);
  });

  it('truncates a headline longer than 80 chars to 77 chars plus ellipsis', async () => {
    const llm = mockWith({ headline: 'y'.repeat(81), risk: 'low', highlights: [] });

    const out = await summarizePullRequest(llm, pr);

    expect(out.headline).toBe(`${'y'.repeat(77)}...`);
    expect(out.headline).toHaveLength(80);
  });

  it('passes a null cost through when the provider reports none', async () => {
    const llm = mockWith({ headline: 'h', risk: 'low', highlights: [] });
    const original = llm.completeStructured.bind(llm);
    vi.spyOn(llm, 'completeStructured').mockImplementation(
      async <T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> => ({
        ...(await original(req)),
        costUsd: null,
      }),
    );

    const out = await summarizePullRequest(llm, pr);

    expect(out.costUsd).toBeNull();
  });

  it('propagates errors from the LLM provider', async () => {
    const llm = mockWith({ headline: 'h', risk: 'low', highlights: [] });
    vi.spyOn(llm, 'completeStructured').mockRejectedValue(new Error('rate limited'));

    await expect(summarizePullRequest(llm, pr)).rejects.toThrow('rate limited');
  });

  it('rejects when the model output does not match the schema', async () => {
    const llm = mockWith({ headline: 'h', risk: 'critical', highlights: [] });

    await expect(summarizePullRequest(llm, pr)).rejects.toThrow(/fixture failed schema/);
  });
});
