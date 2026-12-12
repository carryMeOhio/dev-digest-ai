import { z } from 'zod';
import type { ChatMessage, LLMProvider } from '@devdigest/shared';

export const PrSummarySchema = z.object({
  headline: z.string(),
  risk: z.enum(['low', 'medium', 'high']),
  highlights: z.array(z.string()),
});

export interface PullRequestInput {
  title: string;
  body: string;
  diff: string;
}

export interface PrSummary {
  headline: string;
  risk: 'low' | 'medium' | 'high';
  highlights: string[];
  costUsd: number | null;
  generatedAt: string;
}

const MAX_DIFF_CHARS = 20_000;

export function buildSummaryMessages(pr: PullRequestInput): ChatMessage[] {
  const diff =
    pr.diff.length > MAX_DIFF_CHARS ? `${pr.diff.slice(0, MAX_DIFF_CHARS)}\n[diff truncated]` : pr.diff;
  return [
    { role: 'system', content: 'Summarize the pull request for a reviewer. Respond with JSON only.' },
    { role: 'user', content: `Title: ${pr.title}\n\n${pr.body}\n\n${diff}` },
  ];
}

export async function summarizePullRequest(
  llm: LLMProvider,
  pr: PullRequestInput,
  model = 'gpt-4.1',
): Promise<PrSummary> {
  const res = await llm.completeStructured({
    model,
    schemaName: 'pr_summary',
    schema: PrSummarySchema,
    messages: buildSummaryMessages(pr),
    temperature: 0,
  });
  const highlights = [...new Set(res.data.highlights.map((h) => h.trim()).filter(Boolean))].slice(0, 3);
  const headline = res.data.headline.trim();
  return {
    headline: headline.length > 80 ? `${headline.slice(0, 77)}...` : headline,
    risk: res.data.risk,
    highlights,
    costUsd: res.costUsd,
    generatedAt: new Date().toISOString(),
  };
}
