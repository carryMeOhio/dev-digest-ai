import type { ContextDocCategory } from '@devdigest/shared';
import { EXCLUDED_SEGMENTS } from './constants.js';

/** Pure helpers for the project-context module. No I/O. */

/** Eligible = lowercase `.md` extension and no excluded directory segment. */
export function isEligibleDocPath(path: string): boolean {
  if (!path.endsWith('.md')) return false;
  return !path.split('/').some((seg) => EXCLUDED_SEGMENTS.has(seg));
}

export function splitPath(path: string): { name: string; dir: string } {
  const i = path.lastIndexOf('/');
  return i === -1 ? { name: path, dir: '' } : { name: path.slice(i + 1), dir: path.slice(0, i) };
}

/** First match wins: specs, insights, docs, other. */
export function categorise(path: string): ContextDocCategory {
  const { name } = splitPath(path);
  const dirs = path.split('/').slice(0, -1);
  if (dirs.includes('specs') || /^SPEC-.*\.md$/.test(name) || /\.prd\.md$/.test(name)) {
    return 'specs';
  }
  if (name === 'insights.md' || dirs.includes('insights')) return 'insights';
  if (dirs.includes('docs') || name === 'README.md') return 'docs';
  return 'other';
}

/** Strict UTF-8 decode; `null` when the bytes are not valid UTF-8. */
export function decodeStrictUtf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Code-unit order comparison (locale independent). */
export function comparePaths(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
