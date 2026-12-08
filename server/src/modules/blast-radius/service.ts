import type { BlastRadiusResponse } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { NotFoundError } from '../../platform/errors.js';
import { MAX_CALLERS_PER_SYMBOL } from '../repo-intel/constants.js';
import { toBlastRadiusResponse } from '../../platform/blast-radius-map.js';
import { BlastRadiusRepository } from './repository.js';
import type { BlastStore } from './types.js';

export class BlastRadiusService {
  private repo: BlastStore;

  constructor(
    private container: Container,
    repo?: BlastStore,
  ) {
    this.repo = repo ?? new BlastRadiusRepository(container.db);
  }

  async get(workspaceId: string, prId: string): Promise<BlastRadiusResponse> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');

    const paths = await this.repo.listChangedPaths(prId);
    const result = await this.container.repoIntel.getBlastRadius(pull.repoId, paths);
    return toBlastRadiusResponse(result, MAX_CALLERS_PER_SYMBOL);
  }
}
