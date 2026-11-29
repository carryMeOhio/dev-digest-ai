/**
 * Pure parser for references inside a PR's title, body and commit messages.
 *
 * Only same-repo GitHub issues and repo-relative doc paths are ever returned as
 * fetchable; Jira/Linear keys are reported but never fetched. The parser builds
 * no URLs and performs no I/O, so a hostile PR body cannot steer the server to
 * arbitrary hosts (no SSRF): callers construct api.github.com calls from the
 * parsed `number` / `path` parts only.
 */

export interface PrLinksInput {
  title: string;
  body?: string | null;
  commitMessages?: string[];
  repo: { owner: string; name: string };
  /** The PR's own number; never reported as an issue. */
  selfNumber?: number;
}

export interface ExternalTicket {
  kind: 'jira' | 'linear';
  ref: string;
}

export interface PrLinks {
  /** Same-repo issue/PR numbers, closing keywords first, de-duplicated. */
  issues: number[];
  /** Repo-relative doc paths (.md/.mdx/.txt), validated, de-duplicated. */
  docs: string[];
  /** Jira / Linear keys: listed, never fetched. */
  external: ExternalTicket[];
}

export const MAX_LINKED_ISSUES = 3;
export const MAX_LINKED_DOCS = 3;
export const MAX_EXTERNAL_TICKETS = 5;

const DOC_EXT = /\.(?:md|mdx|txt)$/i;

/** Ticket-like tokens that are not tickets. */
const KEY_DENYLIST = new Set([
  'UTF-8',
  'UTF-16',
  'UTF-32',
  'SHA-1',
  'SHA-256',
  'SHA-384',
  'SHA-512',
  'ISO-8601',
  'ISO-8859',
  'MD-5',
  'HTTP-2',
  'HTTP-1',
  'TLS-1',
  'AES-128',
  'AES-256',
  'RSA-2048',
  'RFC-2119',
  'X-1',
]);

function stripNoise(text: string): string {
  return text
    .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/~~~[\s\S]*?(?:~~~|$)/g, ' ');
}

function sameRepo(owner: string, name: string, repo: { owner: string; name: string }): boolean {
  return owner.toLowerCase() === repo.owner.toLowerCase() && name.toLowerCase() === repo.name.toLowerCase();
}

/** Reject traversal, absolute paths, odd characters and non-doc extensions. */
export function isSafeDocPath(path: string): boolean {
  if (!path || path.length > 200) return false;
  if (path.startsWith('/') || path.startsWith('\\') || path.includes('\\')) return false;
  if (path.includes('://') || path.includes('\0')) return false;
  if (!/^[\w.@+-]+(?:\/[\w.@+-]+)*$/.test(path)) return false;
  if (path.split('/').some((seg) => seg === '..' || seg === '.' || seg === '')) return false;
  return DOC_EXT.test(path);
}

export function parsePrLinks(input: PrLinksInput): PrLinks {
  const { repo, selfNumber } = input;
  const text = stripNoise([input.title, input.body ?? '', ...(input.commitMessages ?? [])].join('\n'));

  const closing: number[] = [];
  const other: number[] = [];
  const push = (list: number[], n: number) => {
    if (!Number.isSafeInteger(n) || n <= 0 || n === selfNumber) return;
    list.push(n);
  };

  // Closing keywords, with #N, owner/repo#N or an issue URL.
  const closingRe =
    /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b:?\s+(?:(?:https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/(?:issues|pull)\/(\d+))|(?:([\w.-]+)\/([\w.-]+))?#(\d+))/gi;
  for (const m of text.matchAll(closingRe)) {
    if (m[3]) {
      if (sameRepo(m[1]!, m[2]!, repo)) push(closing, Number(m[3]));
    } else if (m[6]) {
      if (!m[4] || sameRepo(m[4], m[5]!, repo)) push(closing, Number(m[6]));
    }
  }

  // Issue URLs.
  for (const m of text.matchAll(/https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)/gi)) {
    if (sameRepo(m[1]!, m[2]!, repo)) push(other, Number(m[3]));
  }
  // owner/repo#N
  for (const m of text.matchAll(/(?<![\w/.-])([\w.-]+)\/([\w.-]+)#(\d+)\b/g)) {
    if (sameRepo(m[1]!, m[2]!, repo)) push(other, Number(m[3]));
  }
  // bare #N (not an anchor/fragment, not part of owner/repo#N)
  for (const m of text.matchAll(/(?<![\w/&#.-])#(\d+)\b/g)) push(other, Number(m[1]));

  const issues = [...new Set([...closing, ...other])].slice(0, MAX_LINKED_ISSUES);

  // ---- docs ----
  const docs: string[] = [];
  const addDoc = (p: string) => {
    if (isSafeDocPath(p) && !docs.includes(p)) docs.push(p);
  };
  // Same-repo blob URLs: github.com/<o>/<r>/blob/<ref>/<path>
  for (const m of text.matchAll(/https?:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/blob\/[^/\s]+\/([^\s)>\]"'`?#]+)/gi)) {
    if (sameRepo(m[1]!, m[2]!, repo)) addDoc(m[3]!);
  }
  // Repo-relative paths, scanned after all URLs are removed.
  const noUrls = text.replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, ' ');
  for (const m of noUrls.matchAll(/(?<![\w./@-])((?:[\w.@+-]+\/)*[\w.@+-]+\.(?:md|mdx|txt))(?![\w/-])/gi)) {
    addDoc(m[1]!);
  }

  // ---- jira / linear (listed only) ----
  const external: ExternalTicket[] = [];
  const seen = new Set<string>();
  const addExt = (kind: 'jira' | 'linear', ref: string) => {
    const key = ref.toUpperCase();
    if (seen.has(key) || KEY_DENYLIST.has(key)) return;
    seen.add(key);
    external.push({ kind, ref: key });
  };
  for (const m of text.matchAll(/https?:\/\/linear\.app\/[\w.-]+\/issue\/([A-Za-z][A-Za-z0-9]+-\d+)/gi)) {
    addExt('linear', m[1]!);
  }
  for (const m of noUrls.matchAll(/(?<![\w-])([A-Z][A-Z0-9]+-\d+)(?![\w-])/g)) {
    const key = m[1]!;
    if (/^(?:UTF|SHA|ISO|MD|HTTP|TLS|AES|RSA|RFC|CVE|GH|PR)-/.test(key)) continue;
    addExt('jira', key);
  }

  return {
    issues,
    docs: docs.slice(0, MAX_LINKED_DOCS),
    external: external.slice(0, MAX_EXTERNAL_TICKETS),
  };
}
