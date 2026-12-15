// Covers: AC-29/EC-32 helpers: activeSkills gating (link + global enabled, order kept), skillBlock exact format (never wrapped untrusted)
import { describe, it, expect } from 'vitest';
import { activeSkills, skillBlock } from '../src/modules/reviews/skills.js';
import type { LinkedSkillRow } from '../src/modules/agents/repository.js';

const link = (name: string, order: number, linkOn: boolean, skillOn: boolean): LinkedSkillRow =>
  ({ skill: { name, body: `${name} body`, enabled: skillOn }, order, enabled: linkOn }) as unknown as LinkedSkillRow;

describe('activeSkills', () => {
  // Would fail if: only one of the two gates were applied, or order were lost.
  it('keeps only links where link AND skill are enabled, preserving order', () => {
    const out = activeSkills([
      link('a', 0, true, true),
      link('b', 1, false, true),
      link('c', 2, true, false),
      link('d', 3, true, true),
    ]);
    expect(out.map((l) => l.skill.name)).toEqual(['a', 'd']);
  });
  it('returns [] for no links', () => {
    expect(activeSkills([])).toEqual([]);
  });
});

describe('skillBlock', () => {
  it('formats exactly "### Skill: <name>\\n<body>" with no untrusted wrapper', () => {
    const s = skillBlock('sec', 'Do X\nDo Y');
    expect(s).toBe('### Skill: sec\nDo X\nDo Y');
    expect(s).not.toContain('<untrusted');
  });
});
