import type { PullLookup } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { AppError } from '../../platform/errors.js';
import { PullsRepository } from './repository.js';
import { toPullLookup } from './helpers.js';

type WarnLogger = { warn: (obj: object, msg?: string) => void };

/**
 * Pulls service — resolves a PR addressed by (repo full name, number) to its DB
 * ids. Local-first: it tries a GitHub refresh, but a GitHub failure never fails
 * the lookup when a persisted row exists.
 */
export class PullsService {
  private pulls: PullsRepository;

  constructor(private container: Container) {
    this.pulls = new PullsRepository(container.db);
  }

  async lookup(
    workspaceId: string,
    fullName: string,
    number: number,
    logger?: WarnLogger,
  ): Promise<PullLookup> {
    const repo = await this.pulls.findRepoByFullName(workspaceId, fullName);
    if (!repo) {
      throw new AppError(
        'repo_not_found',
        `Repo ${fullName} is not added to DevDigest. Add it in the web UI first.`,
        404,
      );
    }

    try {
      const gh = await this.container.github();
      const meta = await gh.getPullRequest({ owner: repo.owner, name: repo.name }, number);
      const row = await this.pulls.upsertFromGitHub(workspaceId, repo.id, meta);
      return toPullLookup(row, repo.fullName, true);
    } catch (err) {
      logger?.warn({ err, number }, 'PR lookup: GitHub refresh skipped; falling back to persisted PR');
    }

    const row = await this.pulls.findByRepoAndNumber(workspaceId, repo.id, number);
    if (!row) {
      throw new AppError(
        'pr_not_found',
        `PR #${number} not found in ${fullName} (not synced and GitHub unavailable or PR missing).`,
        404,
      );
    }
    return toPullLookup(row, repo.fullName, false);
  }
}
