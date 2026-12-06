import type { ContextDoc } from '@devdigest/shared';

export interface ScanSnapshot {
  scannedAt: string;
  docs: Omit<ContextDoc, 'used_by'>[];
  truncated: boolean;
}

/**
 * In-memory per-repo scan snapshot plus token counts keyed by git blob sha.
 * Owned by the DI container (never module-level state).
 */
export class ContextScanCache {
  private snapshots = new Map<string, ScanSnapshot>();
  private tokens = new Map<string, number>();

  get(repoId: string): ScanSnapshot | undefined {
    return this.snapshots.get(repoId);
  }
  set(repoId: string, snapshot: ScanSnapshot): void {
    this.snapshots.set(repoId, snapshot);
  }
  tokensFor(sha: string): number | undefined {
    return this.tokens.get(sha);
  }
  setTokens(sha: string, n: number): void {
    this.tokens.set(sha, n);
  }
}
