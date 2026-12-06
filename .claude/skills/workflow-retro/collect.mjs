#!/usr/bin/env node
// workflow-retro collector: turns Claude Code session logs into deterministic metrics (JSON on stdout).
// Dependency-free. Usage:
//   node collect.mjs [--session <id>] [--project-dir <dir>] [--since <ISO>] [--until <ISO>] [--prices <path>]
// Defaults: project dir derived from cwd, newest session log, prices.json next to this script.
// Logs are DATA: this script never executes or interprets their content.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const IDLE_GAP_MS = 5 * 60 * 1000; // gaps longer than this are not "active" time
const PRICE_STALE_DAYS = 90;

// ---------- args ----------
function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (!k.startsWith('--')) continue;
    const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
    a[k.slice(2)] = v;
  }
  return a;
}
const args = parseArgs(process.argv.slice(2));

function fail(msg) {
  process.stdout.write(JSON.stringify({ error: msg }, null, 2) + '\n');
  process.exit(1);
}

const projectDir =
  args['project-dir'] ||
  path.join(os.homedir(), '.claude', 'projects', process.cwd().replace(/[^A-Za-z0-9]/g, '-'));
if (!fs.existsSync(projectDir)) fail(`project log dir not found: ${projectDir}`);

let sessionId = args.session;
if (!sessionId) {
  const logs = fs
    .readdirSync(projectDir)
    .filter((f) => f.endsWith('.jsonl'))
    .map((f) => ({ f, m: fs.statSync(path.join(projectDir, f)).mtimeMs }))
    .sort((x, y) => y.m - x.m);
  if (!logs.length) fail('no session logs found');
  sessionId = logs[0].f.replace(/\.jsonl$/, '');
}
const mainLog = path.join(projectDir, `${sessionId}.jsonl`);
if (!fs.existsSync(mainLog)) fail(`session log not found: ${mainLog}`);
const since = args.since ? Date.parse(args.since) : -Infinity;
const until = args.until ? Date.parse(args.until) : Infinity;

// ---------- prices ----------
const pricesPath = args.prices || path.join(HERE, 'prices.json');
let prices = { models: {} };
try { prices = JSON.parse(fs.readFileSync(pricesPath, 'utf8')); } catch { /* unpriced */ }
function priceFor(model) {
  if (!model) return null;
  if (prices.models[model]) return prices.models[model];
  const keys = Object.keys(prices.models).filter((k) => model.startsWith(k)).sort((a, b) => b.length - a.length);
  return keys.length ? prices.models[keys[0]] : null;
}

// ---------- log parsing ----------
function readJsonl(file) {
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* skip torn line */ }
  }
  return out;
}

const emptyTokens = () => ({ input: 0, output: 0, cache_read: 0, cache_write_5m: 0, cache_write_1h: 0 });
function addUsage(t, u) {
  if (!u) return;
  t.input += u.input_tokens || 0;
  t.output += u.output_tokens || 0;
  t.cache_read += u.cache_read_input_tokens || 0;
  const cw = u.cache_creation_input_tokens || 0;
  const w1h = u.cache_creation?.ephemeral_1h_input_tokens || 0;
  const w5m = u.cache_creation ? (u.cache_creation.ephemeral_5m_input_tokens || 0) : cw;
  t.cache_write_5m += w5m;
  t.cache_write_1h += w1h;
}
const sumTokens = (t) => t.input + t.output + t.cache_read + t.cache_write_5m + t.cache_write_1h;
function costOf(byModel) {
  let usd = 0;
  const unpriced = [];
  for (const [model, t] of Object.entries(byModel)) {
    const p = priceFor(model);
    if (!p) { unpriced.push(model); continue; }
    usd += (t.input * p.input + t.output * p.output + t.cache_read * p.cache_read +
      t.cache_write_5m * p.cache_write_5m + t.cache_write_1h * (p.cache_write_1h ?? p.cache_write_5m)) / 1e6;
  }
  return { usd: Math.round(usd * 10000) / 10000, unpriced };
}
function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((b) => (typeof b === 'string' ? b : b.text || (typeof b.content === 'string' ? b.content : textOf(b.content)) || '')).join('\n');
  return '';
}
const HOOK_RE = /hook (error|blocked)|blocked:|PreToolUse:[A-Za-z]+ hook/i;
const DENY_RE = /user doesn't want to proceed|permission (was )?denied|user rejected|tool use was rejected/i;

/** Parse one log (main or subagent). Counts each message.id once (one reply spans several lines). */
function analyse(file, { scoped }) {
  const entries = readJsonl(file);
  const seen = new Map(); // message.id -> usage (last seen wins; all copies carry the same usage)
  const byModel = {};
  const toolCalls = {};
  const reads = [];
  const bash = [];
  const edits = [];
  const errors = [];
  const toolUses = []; // {id, name, input, ts}
  const toolResults = []; // {tool_use_id, toolUseResult, ts, is_error, text}
  const humanTurns = [];
  const stamps = [];
  let peakContext = 0;
  let lastAssistantText = '';
  let firstPromptLen = null;

  for (const e of entries) {
    const ts = e.timestamp ? Date.parse(e.timestamp) : NaN;
    if (scoped && !Number.isNaN(ts) && (ts < since || ts > until)) continue;
    if (e.type === 'assistant' && e.message) {
      if (!Number.isNaN(ts)) stamps.push(ts);
      const m = e.message;
      const id = m.id || e.uuid;
      if (!seen.has(id)) {
        seen.set(id, true);
        const model = m.model || 'unknown';
        if (model !== '<synthetic>') {
          byModel[model] ||= emptyTokens();
          addUsage(byModel[model], m.usage);
          const u = m.usage || {};
          peakContext = Math.max(peakContext, (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0));
        }
      }
      for (const b of Array.isArray(m.content) ? m.content : []) {
        if (b.type === 'text' && b.text?.trim()) lastAssistantText = b.text;
        if (b.type !== 'tool_use') continue;
        toolCalls[b.name] = (toolCalls[b.name] || 0) + 1;
        // some agents deliver their final report through a hand-back tool instead of plain text
        if (b.name === 'SubagentHandback' && typeof b.input?.message === 'string') lastAssistantText = b.input.message;
        toolUses.push({ id: b.id, name: b.name, input: b.input || {}, ts });
        if (b.name === 'Read' && b.input?.file_path) reads.push(b.input.file_path);
        if (b.name === 'Bash' && b.input?.command) bash.push(b.input.command.trim());
        if ((b.name === 'Edit' || b.name === 'Write') && b.input?.file_path) edits.push(b.input.file_path);
      }
    } else if (e.type === 'user' && e.message) {
      if (!Number.isNaN(ts)) stamps.push(ts);
      const c = e.message.content;
      if (firstPromptLen === null) firstPromptLen = textOf(c).length;
      if (Array.isArray(c) && c.some((b) => b.type === 'tool_result')) {
        for (const b of c) {
          if (b.type !== 'tool_result') continue;
          const text = textOf(b.content);
          toolResults.push({ tool_use_id: b.tool_use_id, toolUseResult: e.toolUseResult, ts, is_error: !!b.is_error, text });
          if (b.is_error) {
            const kind = HOOK_RE.test(text) ? 'hook_block' : DENY_RE.test(text) ? 'permission_denied' : 'tool_error';
            errors.push({ kind, at: e.timestamp, excerpt: text.replace(/\s+/g, ' ').slice(0, 160) });
          }
        }
      } else if (!e.isMeta && !e.isSidechain) {
        // genuine human turns: strip harness-injected wrapper blocks, then require real text left over
        const t = textOf(c)
          .replace(/<(system-reminder|task-notification|ide_[a-z_]+|local-command-[a-z]+|command-[a-z]+)>[\s\S]*?<\/\1>/g, '')
          .replace(/<ide_[a-z_]+>[^\n]*/g, '')
          .trim();
        if (t && !/^\[SYSTEM NOTIFICATION/.test(t) && !/^(Another Claude session sent a message|Base directory for this skill)/.test(t)) {
          humanTurns.push({ at: e.timestamp, chars: t.length });
        }
      }
    }
  }
  stamps.sort((a, b) => a - b);
  let active = 0;
  for (let i = 1; i < stamps.length; i++) active += Math.min(stamps[i] - stamps[i - 1], IDLE_GAP_MS);
  const tokens = emptyTokens();
  for (const t of Object.values(byModel)) for (const k of Object.keys(tokens)) tokens[k] += t[k];
  return {
    start: stamps[0] ?? null,
    end: stamps[stamps.length - 1] ?? null,
    active_ms: active,
    turns: seen.size,
    byModel, tokens, toolCalls, reads, bash, edits, errors, toolUses, toolResults, humanTurns,
    peakContext, finalReportChars: lastAssistantText.length, firstPromptLen,
  };
}

const iso = (ms) => (ms == null ? null : new Date(ms).toISOString());
const secs = (ms) => (ms == null ? null : Math.round(ms / 1000));
const cacheHit = (t) => {
  const denom = t.input + t.cache_read + t.cache_write_5m + t.cache_write_1h;
  return denom ? Math.round((t.cache_read / denom) * 1000) / 1000 : null;
};

// ---------- main session ----------
const main = analyse(mainLog, { scoped: true });

// Agent spawns from the main thread: tool_use id -> spawn info; results map tool_use id -> agentId
const spawns = new Map();
for (const u of main.toolUses) {
  if (u.name === 'Agent' || u.name === 'Task') {
    spawns.set(u.id, {
      tool_use_id: u.id,
      subagent_type: u.input.subagent_type || 'general-purpose',
      description: u.input.description || '',
      model_override: u.input.model || null,
      background: !!u.input.run_in_background,
      prompt_chars: (u.input.prompt || '').length,
      spawned_at: u.ts,
    });
  }
}
const resumes = {};
for (const u of main.toolUses) {
  if (u.name === 'SendMessage') {
    const to = u.input.to || u.input.recipient;
    if (to) resumes[to] = (resumes[to] || 0) + 1;
  }
}
for (const r of main.toolResults) {
  const tur = r.toolUseResult;
  if (tur && typeof tur === 'object' && tur.agentId && spawns.has(r.tool_use_id)) spawns.get(r.tool_use_id).agentId = tur.agentId;
}

// ---------- subagents ----------
const subDir = path.join(projectDir, sessionId, 'subagents');
const agents = [];
if (fs.existsSync(subDir)) {
  for (const f of fs.readdirSync(subDir).filter((x) => /^agent-.*\.jsonl$/.test(x))) {
    const agentId = f.replace(/^agent-/, '').replace(/\.jsonl$/, '');
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(path.join(subDir, `agent-${agentId}.meta.json`), 'utf8')); } catch { /* old format */ }
    const spawn = [...spawns.values()].find((s) => s.agentId === agentId || (meta.toolUseId && s.tool_use_id === meta.toolUseId));
    const a = analyse(path.join(subDir, f), { scoped: false });
    if (a.start == null) continue;
    if (a.end < since || a.start > until) continue; // outside the requested window
    const cost = costOf(a.byModel);
    agents.push({
      agent_id: agentId,
      type: meta.agentType || spawn?.subagent_type || 'unknown',
      description: meta.description || spawn?.description || '',
      model: meta.model || Object.keys(a.byModel)[0] || null,
      model_override: spawn?.model_override ?? null,
      started_at: iso(a.start),
      ended_at: iso(a.end),
      duration_s: secs(a.end - a.start),
      active_s: secs(a.active_ms),
      resumes: resumes[agentId] || 0,
      finished: meta.finished ?? null,
      turns: a.turns,
      tokens: a.tokens,
      tokens_total: sumTokens(a.tokens),
      cache_hit_ratio: cacheHit(a.tokens),
      peak_context_tokens: a.peakContext,
      tool_calls: a.toolCalls,
      errors: a.errors,
      error_counts: a.errors.reduce((m, e) => ((m[e.kind] = (m[e.kind] || 0) + 1), m), {}),
      spawn_prompt_chars: spawn?.prompt_chars ?? a.firstPromptLen,
      final_report_chars: a.finalReportChars,
      files_edited: [...new Set(a.edits)],
      cost_usd_est: cost.usd,
      unpriced_models: cost.unpriced,
      _reads: a.reads,
      _bash: a.bash,
    });
  }
}
agents.sort((x, y) => Date.parse(x.started_at) - Date.parse(y.started_at));
agents.forEach((a, i) => (a.order = i + 1));

// ---------- timeline: parallel groups, union time, parallelism ----------
const intervals = agents.map((a) => [Date.parse(a.started_at), Date.parse(a.ended_at), a.order]);
const groups = [];
for (const [s, e, o] of intervals) {
  const g = groups[groups.length - 1];
  if (g && s < g.end) { g.members.push(o); g.end = Math.max(g.end, e); } else groups.push({ start: s, end: e, members: [o] });
}
const unionMs = groups.reduce((n, g) => n + (g.end - g.start), 0);
const sumMs = intervals.reduce((n, [s, e]) => n + (e - s), 0);

// ---------- redundancy ----------
const readers = {};
const addReads = (who, list) => list.forEach((p) => { readers[p] ||= {}; readers[p][who] = (readers[p][who] || 0) + 1; });
addReads('main', main.reads);
agents.forEach((a) => addReads(`#${a.order} ${a.type}`, a._reads));
const sharedReads = Object.entries(readers)
  .filter(([, w]) => Object.keys(w).length >= 2 || Object.values(w).some((n) => n >= 2))
  .map(([file, by]) => ({ file, by }))
  .sort((a, b) => Object.values(b.by).reduce((x, y) => x + y) - Object.values(a.by).reduce((x, y) => x + y))
  .slice(0, 25);
const repeatedBash = [];
for (const [who, list] of [['main', main.bash], ...agents.map((a) => [`#${a.order} ${a.type}`, a._bash])]) {
  const c = {};
  list.forEach((cmd) => (c[cmd] = (c[cmd] || 0) + 1));
  for (const [cmd, n] of Object.entries(c)) if (n >= 2) repeatedBash.push({ who, times: n, command: cmd.slice(0, 160) });
}
agents.forEach((a) => { delete a._reads; delete a._bash; });

// ---------- totals ----------
const allByModel = {};
for (const src of [main.byModel, ...agents.map((a) => a.tokens && { [a.model || 'unknown']: a.tokens })]) {
  for (const [m, t] of Object.entries(src || {})) {
    allByModel[m] ||= emptyTokens();
    for (const k of Object.keys(t)) allByModel[m][k] += t[k];
  }
}
const totalTokens = emptyTokens();
for (const t of Object.values(allByModel)) for (const k of Object.keys(totalTokens)) totalTokens[k] += t[k];
const totalCost = costOf(allByModel);
const mainCost = costOf(main.byModel);

const priceAgeDays = prices.last_reviewed ? Math.floor((Date.now() - Date.parse(prices.last_reviewed)) / 86400000) : null;

// ---------- mermaid gantt ----------
const g = ['gantt', '  title Agent timeline', '  dateFormat  YYYY-MM-DDTHH:mm:ss', '  axisFormat  %H:%M'];
for (const a of agents) {
  const label = `#${a.order} ${a.type}`.replace(/[:;#]/g, ' ').trim();
  g.push(`  ${label} : a${a.order}, ${a.started_at.slice(0, 19)}, ${Math.max(a.duration_s, 1)}s`);
}

const sessionStart = Math.min(...[main.start, ...agents.map((a) => Date.parse(a.started_at))].filter((x) => x != null));
const sessionEnd = Math.max(...[main.end, ...agents.map((a) => Date.parse(a.ended_at))].filter((x) => x != null));

const out = {
  session_id: sessionId,
  window: { since: args.since || null, until: args.until || null },
  session: {
    started_at: iso(sessionStart),
    ended_at: iso(sessionEnd),
    wall_s: secs(sessionEnd - sessionStart),
    main_active_s: secs(main.active_ms),
    human_turns: main.humanTurns.length,
    ask_user_question_calls: main.toolCalls.AskUserQuestion || 0,
    tokens: totalTokens,
    tokens_total: sumTokens(totalTokens),
    tokens_by_model: allByModel,
    cache_hit_ratio: cacheHit(totalTokens),
    cost_usd_est: totalCost.usd,
    unpriced_models: totalCost.unpriced,
    price_table_age_days: priceAgeDays,
    price_table_stale: priceAgeDays != null && priceAgeDays > PRICE_STALE_DAYS,
  },
  main_thread: {
    turns: main.turns,
    tokens: main.tokens,
    tokens_total: sumTokens(main.tokens),
    cache_hit_ratio: cacheHit(main.tokens),
    peak_context_tokens: main.peakContext,
    cost_usd_est: mainCost.usd,
    tool_calls: main.toolCalls,
    errors: main.errors,
    files_edited: [...new Set(main.edits)],
  },
  agents_count: agents.length,
  agent_types: [...new Set(agents.map((a) => a.type))],
  agents,
  timeline: {
    parallel_groups: groups.map((x) => ({ members: x.members, start: iso(x.start), end: iso(x.end), span_s: secs(x.end - x.start) })),
    agent_time_sum_s: secs(sumMs),
    agent_time_union_s: secs(unionMs),
    parallelism: unionMs ? Math.round((sumMs / unionMs) * 100) / 100 : null,
  },
  redundancy: { shared_reads: sharedReads, repeated_bash: repeatedBash.slice(0, 25) },
  mermaid_gantt: g.join('\n'),
  ledger_seed: {
    date: iso(sessionEnd)?.slice(0, 10) ?? null,
    session_id: sessionId,
    plan: null, spec: null,
    agents: agents.length,
    agent_types: [...new Set(agents.map((a) => a.type))],
    wall_s: secs(sessionEnd - sessionStart),
    tokens: { in: totalTokens.input, out: totalTokens.output, cache_r: totalTokens.cache_read, cache_w: totalTokens.cache_write_5m + totalTokens.cache_write_1h },
    usd_est: totalCost.usd,
    gate1_first_pass: null, gate2_first_pass: null, fix_rounds: null, not_met: null, deferred: null,
    user_interventions: main.humanTurns.length + (main.toolCalls.AskUserQuestion || 0),
  },
};
process.stdout.write(JSON.stringify(out, null, 2) + '\n');
