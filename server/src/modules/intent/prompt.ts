import { z } from 'zod';
import { IntentConfidence, IntentRiskKind, type PrIntentRecord } from '@devdigest/shared';
import { wrapUntrusted, INJECTION_GUARD } from '../../platform/prompt.js';
import {
  MAX_INTENT_CHARS,
  MAX_ITEM_CHARS,
  MAX_ITEMS,
  MAX_RISK_LABEL_CHARS,
} from './constants.js';

/**
 * Intent classifier: ONE structured call, no tools. Every source is wrapped as
 * untrusted data; the output is schema-only and clamped afterwards.
 */

export const PrIntentDerivation = z.object({
  intent: z.string(),
  in_scope: z.array(z.string()),
  out_of_scope: z.array(z.string()),
  risk_areas: z.array(z.object({ label: z.string(), kind: IntentRiskKind })),
  self_confidence: IntentConfidence,
});
export type PrIntentDerivation = z.infer<typeof PrIntentDerivation>;

export interface IntentEvidence {
  title: string;
  branch: string;
  description: string;
  issues: { number: number; body: string; title: string }[];
  docs: { path: string; content: string }[];
  commits: string[];
  files: string[];
}

const SYSTEM =
  `You derive the INTENT of a pull request from the evidence given. Produce:\n` +
  `- "intent": ONE sentence saying what the author set out to change and why.\n` +
  `- "in_scope": at most ${MAX_ITEMS} short items the change is meant to cover.\n` +
  `- "out_of_scope": at most ${MAX_ITEMS} short items the change is NOT meant to cover. Fill this ` +
  `ONLY from evidence that states or clearly implies it; otherwise leave it empty.\n` +
  `- "risk_areas": at most ${MAX_ITEMS} short noun phrases naming where the change is risky, each ` +
  `with a kind (auth, dependency, perf, data, security, other).\n` +
  `- "self_confidence": high, medium or low — how well the evidence supports your answer.\n` +
  `When the evidence is thin, say less rather than guess. Never invent tickets, files or ` +
  `requirements that are not in the evidence.`;

export function buildIntentPrompt(e: IntentEvidence): { system: string; user: string } {
  const sections: string[] = [];
  const add = (label: string, source: string, text: string) => {
    if (text.trim().length === 0) return;
    sections.push(`## ${label}\n${wrapUntrusted(source, text)}`);
  };
  add('Title', 'title', e.title);
  add('Branch', 'branch', e.branch);
  add('Description', 'description', e.description);
  for (const i of e.issues) {
    add(`Issue #${i.number}`, `issue:#${i.number}`, `${i.title}\n\n${i.body}`.trim());
  }
  for (const d of e.docs) add(`Doc ${d.path}`, `doc:${d.path}`, d.content);
  add('Commit messages', 'commits', e.commits.join('\n'));
  add('Changed files', 'files', e.files.join('\n'));
  return { system: `${SYSTEM}\n\n${INJECTION_GUARD}`, user: sections.join('\n\n') };
}

const clip = (s: string, n: number) => s.trim().slice(0, n);

/** Clamp model output: lengths, list sizes, no empty items. */
export function clampDerivation(d: PrIntentDerivation): PrIntentDerivation {
  const list = (xs: string[]) =>
    xs.map((x) => clip(x, MAX_ITEM_CHARS)).filter((x) => x.length > 0).slice(0, MAX_ITEMS);
  return {
    intent: clip(d.intent, MAX_INTENT_CHARS),
    in_scope: list(d.in_scope),
    out_of_scope: list(d.out_of_scope),
    risk_areas: d.risk_areas
      .map((r) => ({ label: clip(r.label, MAX_RISK_LABEL_CHARS), kind: r.kind }))
      .filter((r) => r.label.length > 0)
      .slice(0, MAX_ITEMS),
    self_confidence: d.self_confidence,
  };
}

/**
 * Inner text of the review prompt's `derived-intent` block (reviewer-core wraps
 * and frames it). Returns '' when there is nothing to say, so nothing is
 * injected (omit-when-empty keeps the prompt byte-identical).
 */
export function renderIntentForPrompt(
  rec: Pick<PrIntentRecord, 'intent' | 'in_scope' | 'out_of_scope' | 'risk_areas' | 'confidence'>,
): string {
  const intent = rec.intent.trim();
  if (!intent && rec.in_scope.length === 0 && rec.out_of_scope.length === 0 && rec.risk_areas.length === 0) {
    return '';
  }
  const lines: string[] = [`Intent: ${intent}`, `Confidence: ${rec.confidence}`];
  if (rec.in_scope.length > 0) lines.push('In scope:', ...rec.in_scope.map((x) => `- ${x}`));
  if (rec.out_of_scope.length > 0) lines.push('Out of scope:', ...rec.out_of_scope.map((x) => `- ${x}`));
  if (rec.risk_areas.length > 0) lines.push(`Risk areas: ${rec.risk_areas.map((r) => r.label).join('; ')}`);
  return lines.join('\n');
}
