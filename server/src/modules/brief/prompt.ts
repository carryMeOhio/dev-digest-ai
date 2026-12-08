import type { BlastRadiusStats, SmartDiffRole } from '@devdigest/shared';
import { wrapUntrusted, INJECTION_GUARD, renderProjectContextDoc, type ProjectContextDoc } from '../../platform/prompt.js';
import { MAX_BODY_CHARS, MAX_TITLE_CHARS } from '../intent/constants.js';
import {
  BRIEF_HEADINGS as H,
  MAX_FILE_ROWS,
  MAX_FOCUS,
  MAX_PROMPT_TOKENS,
  MAX_RANGES_PER_FILE,
  MAX_RISKS,
  MAX_SUMMARY,
} from './constants.js';

/**
 * PR brief prompt: ONE structured call, no tools, no patch text. Every
 * untrusted block (title, body, intent, blast names, paths, specs) is wrapped
 * with `wrapUntrusted`; the system message ends with INJECTION_GUARD.
 */

export interface BriefStatsRow {
  path: string;
  role: SmartDiffRole;
  additions: number;
  deletions: number;
  ranges: [number, number][];
}

export interface BriefPromptInput {
  title: string;
  body: string;
  intent: { intent: string; in_scope: string[]; out_of_scope: string[] } | null;
  blast: {
    summary: string;
    stats: BlastRadiusStats;
    endpoints: string[];
    crons: string[];
    truncated: boolean;
  } | null;
  stats: { files: number; additions: number; deletions: number; rows: BriefStatsRow[] };
  specs: ProjectContextDoc[];
}

const SYSTEM =
  `You write a reviewer's brief for a pull request from the evidence given. Produce:\n` +
  `- "summary": at most ${MAX_SUMMARY} characters saying what the change does and where review attention belongs.\n` +
  `- "risk_areas": at most ${MAX_RISKS} items, each with title, explanation, severity (high, medium, low), ` +
  `kind (auth, dependency, perf, data, security, other), file and line.\n` +
  `- "review_focus": at most ${MAX_FOCUS} items, each with file, line and a short reason.\n` +
  `Cite only file paths listed under "${H.stats}". A line must sit inside the ranges listed for that file ` +
  `under "${H.ranges}"; use null when unsure. When the evidence is thin, say less rather than guess. ` +
  `You see line ranges only, never the code itself.`;

const section = (heading: string, body: string) => `${heading}\n${body}`;

function renderRanges(r: [number, number][]): string {
  return r
    .slice(0, MAX_RANGES_PER_FILE)
    .map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`))
    .join(', ');
}

function renderStatsAndRanges(input: BriefPromptInput, nRows: number, nRanges: number): string[] {
  const rows = input.stats.rows.slice(0, MAX_FILE_ROWS);
  const shown = rows.slice(0, nRows);
  const hidden = input.stats.files - shown.length;
  const totals = `${input.stats.files} files, +${input.stats.additions} -${input.stats.deletions}`;
  const more = hidden > 0 ? `\n…and ${hidden} more files` : '';
  const statLines = shown.map((r) => `${r.path} [${r.role}] +${r.additions} -${r.deletions}`).join('\n');
  const out = [
    section(
      H.stats,
      `${totals}${statLines ? '\n' : ''}${statLines ? wrapUntrusted('diff-stats', statLines) : ''}${more}`,
    ),
  ];
  const rangeLines = shown
    .slice(0, nRanges)
    .filter((r) => r.ranges.length > 0)
    .map((r) => `${r.path}: ${renderRanges(r.ranges)}`)
    .join('\n');
  if (rangeLines) out.push(section(H.ranges, wrapUntrusted('changed-ranges', rangeLines)));
  return out;
}

export function buildBriefPrompt(
  input: BriefPromptInput,
  countTokens: (s: string) => number,
): { system: string; user: string } {
  const system = `${SYSTEM}\n\n${INJECTION_GUARD}`;

  const head: string[] = [];
  const prParts: string[] = [wrapUntrusted('title', input.title.slice(0, MAX_TITLE_CHARS))];
  if (input.body.trim()) prParts.push(wrapUntrusted('description', input.body.slice(0, MAX_BODY_CHARS)));
  head.push(section(H.pr, prParts.join('\n')));

  if (input.intent && input.intent.intent.trim()) {
    const i = input.intent;
    const lines = [`Intent: ${i.intent}`];
    if (i.in_scope.length) lines.push('In scope:', ...i.in_scope.map((x) => `- ${x}`));
    if (i.out_of_scope.length) lines.push('Out of scope:', ...i.out_of_scope.map((x) => `- ${x}`));
    head.push(section(H.intent, wrapUntrusted('intent', lines.join('\n'))));
  }

  if (input.blast) {
    const b = input.blast;
    const lines = [
      `Symbols: ${b.stats.symbols}, callers: ${b.stats.callers}, endpoints: ${b.stats.endpoints}, crons: ${b.stats.crons}`,
      `Truncated: ${b.truncated ? 'yes' : 'no'}`,
    ];
    if (b.summary.trim()) lines.push(b.summary);
    if (b.endpoints.length) lines.push(`Endpoints: ${b.endpoints.join(', ')}`);
    if (b.crons.length) lines.push(`Crons: ${b.crons.join(', ')}`);
    head.push(section(H.blast, wrapUntrusted('blast-radius', lines.join('\n'))));
  }

  const build = (nRows: number, nRanges: number) =>
    [...head, ...renderStatsAndRanges(input, nRows, nRanges)].join('\n\n');

  // NFR-2: drop range rows, then stats rows, from the end until within budget.
  let nRows = Math.min(input.stats.rows.length, MAX_FILE_ROWS);
  let nRanges = nRows;
  let user = build(nRows, nRanges);
  while (countTokens(system + user) > MAX_PROMPT_TOKENS && nRows > 0) {
    if (nRanges > 0) nRanges = Math.floor(nRanges / 2);
    else nRows = Math.floor(nRows / 2);
    user = build(nRows, nRanges);
  }

  if (input.specs.length > 0) {
    user += `\n\n${section(H.specs, input.specs.map(renderProjectContextDoc).join('\n'))}`;
  }
  return { system, user };
}
