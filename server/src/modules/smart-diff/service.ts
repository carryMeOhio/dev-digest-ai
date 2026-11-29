import type { SmartDiffResponse } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { NotFoundError } from '../../platform/errors.js';
import { buildSmartDiff } from './build.js';
import { SmartDiffRepository } from './repository.js';
import type { SmartDiffStore } from './types.js';

export class SmartDiffService {
  private repo: SmartDiffStore;

  constructor(
    private container: Container,
    repo?: SmartDiffStore,
  ) {
    this.repo = repo ?? new SmartDiffRepository(container.db);
  }

  async get(workspaceId: string, prId: string): Promise<SmartDiffResponse> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');

    const [files, anchors] = await Promise.all([
      this.repo.listFiles(prId),
      this.repo.listOpenFindingAnchors(prId),
    ]);

    let percentiles = new Map<string, number>();
    try {
      const ranks = await this.container.repoIntel.getFileRank(
        pull.repoId,
        files.map((f) => f.path),
      );
      percentiles = new Map(ranks.map((r) => [r.path, r.percentile]));
    } catch {
      // ranking is best-effort: fall back to changed-lines ordering
    }

    return buildSmartDiff({ files, anchors, percentiles });
  }
}
