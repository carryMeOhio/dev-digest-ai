// Covers: AC-64 (prompt_hash changes with system prompt / skill body / skill set / order), AC-65 (dataset_version order-independent)
import { describe, it, expect } from 'vitest';
import { promptHash, datasetVersion } from '../src/modules/eval/hashing.js';

const skills = [
  { name: 'a', body: 'A body' },
  { name: 'b', body: 'B body' },
];

describe('promptHash (AC-64)', () => {
  it('is stable for equal input', () => {
    expect(promptHash('sys', skills)).toBe(promptHash('sys', skills.map((s) => ({ ...s }))));
  });
  // Would fail if: the hash ignored any component.
  it('changes when the system prompt changes', () => {
    expect(promptHash('sys2', skills)).not.toBe(promptHash('sys', skills));
  });
  it('changes when a skill body is edited', () => {
    expect(promptHash('sys', [skills[0]!, { name: 'b', body: 'B body!' }])).not.toBe(promptHash('sys', skills));
  });
  it('changes when a skill is removed, renamed or reordered', () => {
    const base = promptHash('sys', skills);
    expect(promptHash('sys', [skills[0]!])).not.toBe(base);
    expect(promptHash('sys', [{ name: 'a2', body: 'A body' }, skills[1]!])).not.toBe(base);
    expect(promptHash('sys', [skills[1]!, skills[0]!])).not.toBe(base);
  });
});

describe('datasetVersion (AC-65)', () => {
  const p = [
    { id: 'c1', version: 1 },
    { id: 'c2', version: 3 },
  ];
  // Would fail if: order of cases mattered.
  it('is order independent', () => {
    expect(datasetVersion([...p].reverse())).toBe(datasetVersion(p));
  });
  it('changes when a case version changes or a case is added', () => {
    const base = datasetVersion(p);
    expect(datasetVersion([p[0]!, { id: 'c2', version: 4 }])).not.toBe(base);
    expect(datasetVersion([...p, { id: 'c3', version: 1 }])).not.toBe(base);
  });
});
