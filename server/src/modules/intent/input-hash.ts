import { PROMPT_VERSION } from './constants.js';

export interface InputHashParts {
  provider: string;
  model: string;
  title: string;
  body: string;
  branch: string;
  headSha: string;
  paths: string[];
  commitSubjects: string[];
}

/**
 * SHA-256 (Web Crypto) over everything that determines the derivation, EXCEPT
 * fetched issue/doc contents (editing those needs a manual Refresh by design).
 * Paths are sorted so file order never busts the cache.
 */
export async function computeInputHash(p: InputHashParts): Promise<string> {
  const payload = JSON.stringify([
    PROMPT_VERSION,
    p.provider,
    p.model,
    p.title,
    p.body,
    p.branch,
    p.headSha,
    [...p.paths].sort(),
    p.commitSubjects,
  ]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
