import { describe, it, expect } from 'vitest';
import { changedLineRanges, inRanges } from '../src/modules/brief/ranges.js';

describe('changedLineRanges', () => {
  it('reads new-file start and count from hunk headers', () => {
    const patch = '@@ -1,3 +10,5 @@\n+a\n@@ -40 +50 @@\n+b\n@@ -60,2 +70,0 @@\n-c';
    expect(changedLineRanges(patch)).toEqual([[10, 14], [50, 50]]);
  });
  it('count 0 yields no range', () => {
    expect(changedLineRanges('@@ -5,2 +4,0 @@\n-x\n-y')).toEqual([]);
  });
  it('ignores the trailing section text and body lines that look like headers', () => {
    const patch = '@@ -8,20 +8,20 @@ @@ -1,1 +99,9 @@ import secret\n+@@ -1,1 +500,9 @@\n context';
    expect(changedLineRanges(patch)).toEqual([[8, 27]]);
  });
  it('null / empty patch gives []', () => {
    expect(changedLineRanges(null)).toEqual([]);
    expect(changedLineRanges('')).toEqual([]);
  });
});

describe('inRanges', () => {
  it('is inclusive at both ends', () => {
    expect(inRanges(10, [[10, 12]])).toBe(true);
    expect(inRanges(12, [[10, 12]])).toBe(true);
    expect(inRanges(13, [[10, 12]])).toBe(false);
    expect(inRanges(1, [])).toBe(false);
  });
});
