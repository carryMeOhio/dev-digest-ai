import {
  DEFAULT_PROJECT_CONTEXT_BUDGET,
  MAX_PROJECT_CONTEXT_BUDGET,
  type ContextAttachments,
  type ContextDocContent,
  type ContextDocList,
  type RepoRef,
} from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError } from '../../platform/errors.js';
import { PROJECT_CONTEXT_HEADING, renderProjectContextDoc } from '../../platform/prompt.js';
import { ContextRepository } from './repository.js';
import type { ScanSnapshot } from './scan-cache.js';
import { MAX_DOC_BYTES, MAX_LISTED_DOCS, SCAN_READ_CONCURRENCY } from './constants.js';
import {
  categorise,
  comparePaths,
  decodeStrictUtf8,
  isEligibleDocPath,
  splitPath,
} from './helpers.js';

type RepoRow = { id: string; owner: string; name: string };

const repoNotFound = () => new AppError('repo_not_found', 'Repo not found', 404);
const docNotFound = () => new AppError('doc_not_found', 'Doc not found', 404);

/** Run `fn` over `items` with at most `limit` in flight, preserving order. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * Project-context service: lists a repo's tracked Markdown docs, serves their
 * content, and manages agent/skill attachments. Never calls an LLM.
 */
export class ProjectContextService {
  private repo: ContextRepository;

  constructor(private container: Container) {
    this.repo = new ContextRepository(container.db);
  }

  private async requireRepo(ws: string, repoId: string): Promise<RepoRow> {
    const row = await this.repo.repoInWorkspace(ws, repoId);
    if (!row) throw repoNotFound();
    return row;
  }

  private ref(r: RepoRow): RepoRef {
    return { owner: r.owner, name: r.name };
  }

  /** Cached snapshot or a fresh scan; `null` when the repo has no clone. */
  private async snapshot(r: RepoRow, force = false): Promise<ScanSnapshot | null> {
    const cache = this.container.contextScanCache;
    if (!force) {
      const hit = cache.get(r.id);
      if (hit) return hit;
    }
    const snap = await this.scan(r);
    if (snap) cache.set(r.id, snap);
    return snap;
  }

  private async scan(r: RepoRow): Promise<ScanSnapshot | null> {
    const ref = this.ref(r);
    const tracked = await this.container.git.listTrackedFiles(ref);
    if (tracked === null) return null;
    const cache = this.container.contextScanCache;
    const eligible = tracked
      .filter((f) => isEligibleDocPath(f.path))
      .sort((a, b) => comparePaths(a.path, b.path));
    const truncated = eligible.length > MAX_LISTED_DOCS;
    const listed = eligible.slice(0, MAX_LISTED_DOCS);

    const docs = await mapLimit(listed, SCAN_READ_CONCURRENCY, async (f) => {
      const { name, dir } = splitPath(f.path);
      const base = { path: f.path, name, dir, category: categorise(f.path), size: f.size };
      if (f.size > MAX_DOC_BYTES) {
        return { ...base, status: 'too_large' as const, tokens: null };
      }
      let content: string | null = null;
      try {
        content = decodeStrictUtf8(await this.container.git.readFileBytes(ref, f.path));
      } catch {
        content = null; // incl. E_PATH_ESCAPE
      }
      if (content === null) return { ...base, status: 'unreadable' as const, tokens: null };
      let tokens = cache.tokensFor(f.sha);
      if (tokens === undefined) {
        tokens = this.container.tokenizer.count(
          renderProjectContextDoc({ path: f.path, content }),
        );
        cache.setTokens(f.sha, tokens);
      }
      return { ...base, status: 'ok' as const, tokens };
    });
    return { scannedAt: new Date().toISOString(), docs, truncated };
  }

  private async toList(ws: string, r: RepoRow, snap: ScanSnapshot | null): Promise<ContextDocList> {
    const headingTokens = this.container.tokenizer.count(PROJECT_CONTEXT_HEADING);
    if (!snap) {
      return {
        status: 'not_cloned',
        docs: [],
        truncated: false,
        scanned_at: null,
        heading_tokens: headingTokens,
        cap: MAX_LISTED_DOCS,
      };
    }
    const counts = await this.repo.usedByCounts(ws, r.id);
    return {
      status: 'ok',
      docs: snap.docs.map((d) => ({ ...d, used_by: counts.get(d.path) ?? 0 })),
      truncated: snap.truncated,
      scanned_at: snap.scannedAt,
      heading_tokens: headingTokens,
      cap: MAX_LISTED_DOCS,
    };
  }

  async list(ws: string, repoId: string): Promise<ContextDocList> {
    const r = await this.requireRepo(ws, repoId);
    return this.toList(ws, r, await this.snapshot(r));
  }

  async rescan(ws: string, repoId: string): Promise<ContextDocList> {
    const r = await this.requireRepo(ws, repoId);
    return this.toList(ws, r, await this.snapshot(r, true));
  }

  async content(ws: string, repoId: string, path: string): Promise<ContextDocContent> {
    const r = await this.requireRepo(ws, repoId);
    const snap = await this.snapshot(r);
    const entry = snap?.docs.find((d) => d.path === path);
    if (!entry || entry.status !== 'ok') throw docNotFound();
    let content: string | null;
    try {
      content = decodeStrictUtf8(await this.container.git.readFileBytes(this.ref(r), path));
    } catch {
      content = null;
    }
    if (content === null) throw docNotFound();
    const { agentIds, skillIds } = await this.repo.directAttachers(ws, r.id, path);
    return {
      path,
      content,
      attached_agent_ids: agentIds,
      attached_skill_ids: skillIds,
    };
  }

  async getAgentAttachments(ws: string, agentId: string, repoId: string): Promise<ContextAttachments> {
    const r = await this.requireRepo(ws, repoId);
    if (!(await this.repo.agentInWorkspace(ws, agentId))) throw new AppError('agent_not_found', 'Agent not found', 404);
    const [paths, inherited] = await Promise.all([
      this.repo.agentDocs(agentId, r.id),
      this.repo.inheritedForAgent(agentId, r.id),
    ]);
    return {
      repo_id: r.id,
      paths,
      inherited: inherited.flatMap((s) =>
        s.paths.map((path) => ({ path, skill_id: s.skillId, skill_name: s.skillName })),
      ),
    };
  }

  async getSkillAttachments(ws: string, skillId: string, repoId: string): Promise<ContextAttachments> {
    const r = await this.requireRepo(ws, repoId);
    if (!(await this.repo.skillInWorkspace(ws, skillId))) throw new AppError('skill_not_found', 'Skill not found', 404);
    return { repo_id: r.id, paths: await this.repo.skillDocs(skillId, r.id), inherited: [] };
  }

  async setAgentAttachments(
    ws: string,
    agentId: string,
    repoId: string,
    paths: string[],
  ): Promise<ContextAttachments> {
    const r = await this.requireRepo(ws, repoId);
    if (!(await this.repo.agentInWorkspace(ws, agentId))) throw new AppError('agent_not_found', 'Agent not found', 404);
    const stored = await this.repo.agentDocs(agentId, r.id);
    await this.assertAttachable(r, paths, stored);
    await this.repo.replaceAgentDocs(agentId, r.id, paths);
    return this.getAgentAttachments(ws, agentId, repoId);
  }

  async setSkillAttachments(
    ws: string,
    skillId: string,
    repoId: string,
    paths: string[],
  ): Promise<ContextAttachments> {
    const r = await this.requireRepo(ws, repoId);
    if (!(await this.repo.skillInWorkspace(ws, skillId))) throw new AppError('skill_not_found', 'Skill not found', 404);
    const stored = await this.repo.skillDocs(skillId, r.id);
    await this.assertAttachable(r, paths, stored);
    await this.repo.replaceSkillDocs(skillId, r.id, paths);
    return this.getSkillAttachments(ws, skillId, repoId);
  }

  /** Each path must be in the current doc list or already stored for this owner and repo. */
  private async assertAttachable(r: RepoRow, paths: string[], stored: string[]): Promise<void> {
    const snap = await this.snapshot(r);
    if (!snap) throw new AppError('repo_not_cloned', 'Repo has no local clone', 409);
    const known = new Set([...snap.docs.map((d) => d.path), ...stored]);
    if (paths.some((p) => !known.has(p))) throw docNotFound();
  }

  /** Token budget for project context; invalid or absent values fall back to the default. */
  async getBudget(ws: string): Promise<number> {
    const v = await this.repo.budgetSetting(ws);
    return typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= MAX_PROJECT_CONTEXT_BUDGET
      ? v
      : DEFAULT_PROJECT_CONTEXT_BUDGET;
  }
}
