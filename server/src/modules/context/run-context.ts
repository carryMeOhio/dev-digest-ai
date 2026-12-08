import type { ContextDocApplied, RepoRef } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import type { RunLogger } from '../../platform/run-logger.js';
import { renderProjectContextDoc, type ProjectContextDoc } from '../../platform/prompt.js';
import { ContextRepository } from './repository.js';
import { ProjectContextService } from './service.js';
import { MAX_DOC_BYTES } from './constants.js';
import { comparePaths, decodeStrictUtf8, isEligibleDocPath } from './helpers.js';

export interface ResolvedProjectContext {
  docs: ProjectContextDoc[];
  applied: ContextDocApplied[];
  tokens: number;
}

type Entry = { path: string; source: 'agent' | 'skill'; skillName: string | null };

const EMPTY: ResolvedProjectContext = { docs: [], applied: [], tokens: 0 };

/** The slice of a logger the resolvers need (RunLogger satisfies it). */
export type ContextLog = { info(msg: string, data?: unknown): void };

/**
 * Resolve the docs attached to this agent (directly or via enabled skills) for
 * this repo, read them from the working tree, and apply the token budget.
 * Docs are returned in attachment order; the first overflow and every later doc
 * are skipped. Throws only for attachment lookup failures: the caller treats
 * that as best-effort.
 */
export async function resolveProjectContext(
  container: Container,
  input: {
    workspaceId: string;
    repo: { id: string; owner: string; name: string };
    agent: { id: string };
    runLog: RunLogger;
  },
): Promise<ResolvedProjectContext> {
  const { workspaceId, repo, agent, runLog } = input;
  const ctxRepo = new ContextRepository(container.db);

  const direct = await ctxRepo.agentDocs(agent.id, repo.id);
  const links = await container.agentsRepo.linkedSkills(agent.id);
  const active = links.filter((l) => l.enabled && l.skill.enabled);

  const entries: Entry[] = [];
  const seen = new Set<string>();
  const push = (e: Entry) => {
    if (seen.has(e.path)) return;
    seen.add(e.path);
    entries.push(e);
  };
  for (const path of direct) push({ path, source: 'agent', skillName: null });
  for (const l of active) {
    for (const path of await ctxRepo.skillDocs(l.skill.id, repo.id)) {
      push({ path, source: 'skill', skillName: l.skill.name });
    }
  }

  if (entries.length === 0) {
    runLog.info('project context: none attached');
    return EMPTY;
  }

  return applyContextBudget(container, workspaceId, repo, entries, runLog);
}

/**
 * Repo-level resolve for non-agent callers (the PR brief): the union of docs
 * attached to any workspace agent (directly or via enabled skills) for this repo,
 * in path order, under the same budget rules.
 */
export async function resolveRepoProjectContext(
  container: Container,
  input: {
    workspaceId: string;
    repo: { id: string; owner: string; name: string };
    log: ContextLog;
  },
): Promise<ResolvedProjectContext> {
  const { workspaceId, repo, log } = input;
  const counts = await new ContextRepository(container.db).usedByCounts(workspaceId, repo.id);
  const paths = [...counts.keys()].sort(comparePaths);
  if (paths.length === 0) {
    log.info('project context: none attached');
    return EMPTY;
  }
  const entries: Entry[] = paths.map((path) => ({ path, source: 'agent', skillName: null }));
  return applyContextBudget(container, workspaceId, repo, entries, log);
}

async function applyContextBudget(
  container: Container,
  workspaceId: string,
  repo: { id: string; owner: string; name: string },
  entries: Entry[],
  runLog: ContextLog,
): Promise<ResolvedProjectContext> {
  const budget = await new ProjectContextService(container).getBudget(workspaceId);
  const ref: RepoRef = { owner: repo.owner, name: repo.name };

  let tracked: Map<string, number> | null = null;
  try {
    const files = await container.git.listTrackedFiles(ref);
    if (files) tracked = new Map(files.filter((f) => isEligibleDocPath(f.path)).map((f) => [f.path, f.size]));
  } catch {
    tracked = null;
  }

  const base = (e: Entry) => ({
    path: e.path,
    source: e.source,
    ...(e.skillName ? { skill_name: e.skillName } : {}),
  });
  const docs: ProjectContextDoc[] = [];
  const applied: ContextDocApplied[] = [];
  let running = 0;
  let overBudget = false;

  const skip = (e: Entry, reason: NonNullable<ContextDocApplied['reason']>, tokens: number | null = null) => {
    applied.push({ ...base(e), tokens, status: 'skipped', reason });
    runLog.info(`project context: ${e.path} skipped (${reason})`);
  };

  for (const e of entries) {
    if (tracked === null) {
      skip(e, 'repo_unavailable');
      continue;
    }
    if (overBudget) {
      skip(e, 'budget');
      continue;
    }
    const size = tracked.get(e.path);
    if (size === undefined) {
      skip(e, 'missing');
      continue;
    }
    if (size > MAX_DOC_BYTES) {
      skip(e, 'too_large');
      continue;
    }
    let bytes: Uint8Array;
    try {
      bytes = await container.git.readFileBytes(ref, e.path);
    } catch (err) {
      skip(e, (err as { code?: string }).code === 'E_PATH_ESCAPE' ? 'outside_clone' : 'missing');
      continue;
    }
    const content = decodeStrictUtf8(bytes);
    if (content === null) {
      skip(e, 'unreadable');
      continue;
    }
    const doc = { path: e.path, content };
    const tokens = container.tokenizer.count(renderProjectContextDoc(doc));
    if (running + tokens > budget) {
      overBudget = true;
      skip(e, 'budget', tokens);
      continue;
    }
    running += tokens;
    docs.push(doc);
    applied.push({ ...base(e), tokens, status: 'included' });
    runLog.info(`project context: ${e.path} included ~${tokens} tokens`);
  }

  runLog.info(
    `project context: ${docs.length} included (~${running} tokens), ${applied.length - docs.length} skipped`,
  );
  return { docs, applied, tokens: running };
}
