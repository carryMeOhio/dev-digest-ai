import type { LinkedSkillRow } from '../agents/repository.js';

/**
 * Pure skill helpers shared by real reviews (RunExecutor.resolveSkills) and
 * eval runs, so both build byte-identical `## Skills / rules` blocks.
 */

/** Skills that apply to a run: link enabled AND skill enabled, link order kept. */
export function activeSkills(links: LinkedSkillRow[]): LinkedSkillRow[] {
  return links.filter((l) => l.enabled && l.skill.enabled);
}

/** One named skill block. Never wrapped as untrusted (skill bodies are trusted rules). */
export function skillBlock(name: string, body: string): string {
  return `### Skill: ${name}\n${body}`;
}
