import { describe, it, expect } from 'vitest';
import { parsePrLinks, isSafeDocPath } from '../src/platform/pr-links.js';

const repo = { owner: 'acme', name: 'payments-api' };
const parse = (o: Partial<Parameters<typeof parsePrLinks>[0]>) =>
  parsePrLinks({ title: '', body: '', commitMessages: [], repo, selfNumber: 482, ...o });

describe('parsePrLinks', () => {
  it('finds closing keywords, bare #N and same-repo owner/repo#N', () => {
    const r = parse({ body: 'Closes #471. Also see #12 and acme/payments-api#33 and other/repo#9' });
    expect(r.issues).toEqual([471, 33, 12]);
  });

  it('puts closing-keyword refs first', () => {
    expect(parse({ body: 'See #5. Fixes #6' }).issues).toEqual([6, 5]);
  });

  it('skips the PR own number', () => {
    expect(parse({ body: 'Closes #482 and #7' }).issues).toEqual([7]);
  });

  it('reads the title and commit messages, not just the body', () => {
    expect(parse({ body: '', commitMessages: ['Fix rate limit (#471)\n\nbody'] }).issues).toEqual([471]);
    expect(parse({ title: 'Resolves #9: thing' }).issues).toEqual([9]);
  });

  it('accepts same-repo issue URLs only', () => {
    const r = parse({
      body: 'https://github.com/acme/payments-api/issues/40 https://github.com/evil/x/issues/41',
    });
    expect(r.issues).toEqual([40]);
  });

  it('ignores refs inside HTML comments and fenced code', () => {
    const r = parse({ body: '<!-- Closes #1 -->\n```\nfixes #2\n```\nreal #3' });
    expect(r.issues).toEqual([3]);
  });

  it('does not treat URL fragments as issue refs', () => {
    expect(parse({ body: 'see https://example.com/page#12' }).issues).toEqual([]);
  });

  it('caps issues at 3', () => {
    expect(parse({ body: '#1 #2 #3 #4 #5' }).issues).toHaveLength(3);
  });

  it('extracts repo-relative docs and same-repo blob URLs', () => {
    const r = parse({
      body:
        'Plan: docs/plans/rate-limit.md and https://github.com/acme/payments-api/blob/main/docs/spec.mdx ' +
        'but https://github.com/other/r/blob/main/docs/x.md and https://evil.test/a/b.md',
    });
    expect(r.docs).toEqual(['docs/spec.mdx', 'docs/plans/rate-limit.md']);
  });

  it('rejects traversal, absolute paths and non-doc extensions', () => {
    expect(isSafeDocPath('../secrets.md')).toBe(false);
    expect(isSafeDocPath('docs/../../etc/x.md')).toBe(false);
    expect(isSafeDocPath('/etc/passwd.txt')).toBe(false);
    expect(isSafeDocPath('docs/run.sh')).toBe(false);
    expect(isSafeDocPath('docs/ok.md')).toBe(true);
    expect(parse({ body: 'see ../../x.md' }).docs).toEqual([]);
  });

  it('lists jira and linear keys, minus the denylist', () => {
    const r = parse({
      body: 'PAY-123 and UTF-8 and SHA-256 and ISO-8601 https://linear.app/acme/issue/ENG-45/slug',
    });
    expect(r.external).toEqual([
      { kind: 'linear', ref: 'ENG-45' },
      { kind: 'jira', ref: 'PAY-123' },
    ]);
  });

  it('never returns fetchable data for jira/linear', () => {
    expect(parse({ body: 'PAY-9' }).issues).toEqual([]);
  });
});
