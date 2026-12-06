import { describe, it, expect } from 'vitest';
import {
  categorise,
  isEligibleDocPath,
  decodeStrictUtf8,
  splitPath,
  comparePaths,
} from '../src/modules/context/helpers.js';
import { EXCLUDED_DIRS } from '../src/modules/repo-intel/constants.js';

describe('context helpers', () => {
  it.each([
    ['docs/specs/x.md', 'specs'],
    ['docs/SPEC-01-a.md', 'specs'],
    ['a/feature.prd.md', 'specs'],
    ['server/insights.md', 'insights'],
    ['docs/adr/1.md', 'docs'],
    ['README.md', 'docs'],
    ['CHANGELOG.md', 'other'],
  ])('categorise %s -> %s (AC-2)', (p, c) => {
    expect(categorise(p)).toBe(c);
  });

  it('eligibility: lowercase .md only, case-sensitive (AC-1)', () => {
    expect(isEligibleDocPath('docs/a.md')).toBe(true);
    expect(isEligibleDocPath('docs/a.MD')).toBe(false);
    expect(isEligibleDocPath('docs/a.txt')).toBe(false);
  });

  it('excludes every excluded directory segment (AC-1)', () => {
    expect(EXCLUDED_DIRS.length).toBeGreaterThan(0);
    for (const d of EXCLUDED_DIRS) {
      expect(isEligibleDocPath(`${d}/x/y.md`)).toBe(false);
      expect(isEligibleDocPath(`a/${d}/y.md`)).toBe(false);
    }
  });

  it('invalid UTF-8 -> null, valid -> string (AC-12)', () => {
    expect(decodeStrictUtf8(new Uint8Array([0xff, 0xfe, 0x41]))).toBeNull();
    expect(decodeStrictUtf8(new TextEncoder().encode('héllo'))).toBe('héllo');
  });

  it('splitPath and comparePaths', () => {
    expect(splitPath('a/b/c.md')).toEqual({ name: 'c.md', dir: 'a/b' });
    expect(splitPath('c.md')).toEqual({ name: 'c.md', dir: '' });
    expect(['b.md', 'B.md', 'a.md'].sort(comparePaths)).toEqual(['B.md', 'a.md', 'b.md']);
  });
});
