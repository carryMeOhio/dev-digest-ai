import { and, asc, eq } from 'drizzle-orm';
import * as t from '../../db/schema.js';
import type { Db } from '../../db/client.js';

/** Persistence for project-context attachments. The only drizzle-importing file here. */
export class ContextRepository {
  constructor(private db: Db) {}

  async repoInWorkspace(ws: string, repoId: string) {
    const [row] = await this.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.id, repoId), eq(t.repos.workspaceId, ws)));
    return row;
  }

  async agentInWorkspace(ws: string, agentId: string) {
    const [row] = await this.db
      .select()
      .from(t.agents)
      .where(and(eq(t.agents.id, agentId), eq(t.agents.workspaceId, ws)));
    return row;
  }

  async skillInWorkspace(ws: string, skillId: string) {
    const [row] = await this.db
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.id, skillId), eq(t.skills.workspaceId, ws)));
    return row;
  }

  async agentDocs(agentId: string, repoId: string): Promise<string[]> {
    const rows = await this.db
      .select({ path: t.agentContextDocs.path })
      .from(t.agentContextDocs)
      .where(and(eq(t.agentContextDocs.agentId, agentId), eq(t.agentContextDocs.repoId, repoId)))
      .orderBy(asc(t.agentContextDocs.order));
    return rows.map((r) => r.path);
  }

  async skillDocs(skillId: string, repoId: string): Promise<string[]> {
    const rows = await this.db
      .select({ path: t.skillContextDocs.path })
      .from(t.skillContextDocs)
      .where(and(eq(t.skillContextDocs.skillId, skillId), eq(t.skillContextDocs.repoId, repoId)))
      .orderBy(asc(t.skillContextDocs.order));
    return rows.map((r) => r.path);
  }

  async replaceAgentDocs(agentId: string, repoId: string, paths: string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(t.agentContextDocs)
        .where(and(eq(t.agentContextDocs.agentId, agentId), eq(t.agentContextDocs.repoId, repoId)));
      if (paths.length === 0) return;
      await tx
        .insert(t.agentContextDocs)
        .values(paths.map((path, order) => ({ agentId, repoId, path, order })));
    });
  }

  async replaceSkillDocs(skillId: string, repoId: string, paths: string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(t.skillContextDocs)
        .where(and(eq(t.skillContextDocs.skillId, skillId), eq(t.skillContextDocs.repoId, repoId)));
      if (paths.length === 0) return;
      await tx
        .insert(t.skillContextDocs)
        .values(paths.map((path, order) => ({ skillId, repoId, path, order })));
    });
  }

  /** Docs reached through the agent's enabled skills (both gates open), in link order. */
  async inheritedForAgent(
    agentId: string,
    repoId: string,
  ): Promise<{ skillId: string; skillName: string; paths: string[] }[]> {
    const links = await this.db
      .select({ skillId: t.skills.id, skillName: t.skills.name })
      .from(t.agentSkills)
      .innerJoin(t.skills, eq(t.agentSkills.skillId, t.skills.id))
      .where(
        and(
          eq(t.agentSkills.agentId, agentId),
          eq(t.agentSkills.enabled, true),
          eq(t.skills.enabled, true),
        ),
      )
      .orderBy(asc(t.agentSkills.order));
    const out: { skillId: string; skillName: string; paths: string[] }[] = [];
    for (const l of links) {
      const paths = await this.skillDocs(l.skillId, repoId);
      if (paths.length > 0) out.push({ skillId: l.skillId, skillName: l.skillName, paths });
    }
    return out;
  }

  /** Per path: number of distinct agents (in `ws`) that use it, directly or via an enabled skill. */
  async usedByCounts(ws: string, repoId: string): Promise<Map<string, number>> {
    const direct = await this.db
      .select({ agentId: t.agentContextDocs.agentId, path: t.agentContextDocs.path })
      .from(t.agentContextDocs)
      .innerJoin(t.agents, eq(t.agentContextDocs.agentId, t.agents.id))
      .where(and(eq(t.agentContextDocs.repoId, repoId), eq(t.agents.workspaceId, ws)));
    const viaSkill = await this.db
      .select({ agentId: t.agentSkills.agentId, path: t.skillContextDocs.path })
      .from(t.skillContextDocs)
      .innerJoin(t.skills, eq(t.skillContextDocs.skillId, t.skills.id))
      .innerJoin(t.agentSkills, eq(t.agentSkills.skillId, t.skills.id))
      .innerJoin(t.agents, eq(t.agentSkills.agentId, t.agents.id))
      .where(
        and(
          eq(t.skillContextDocs.repoId, repoId),
          eq(t.agents.workspaceId, ws),
          eq(t.agentSkills.enabled, true),
          eq(t.skills.enabled, true),
        ),
      );
    const byPath = new Map<string, Set<string>>();
    for (const r of [...direct, ...viaSkill]) {
      const set = byPath.get(r.path) ?? new Set<string>();
      set.add(r.agentId);
      byPath.set(r.path, set);
    }
    return new Map([...byPath].map(([p, s]) => [p, s.size]));
  }

  /** Agents and skills (in `ws`) with a direct attachment to `path` on this repo. */
  async directAttachers(
    ws: string,
    repoId: string,
    path: string,
  ): Promise<{ agentIds: string[]; skillIds: string[] }> {
    const agentRows = await this.db
      .select({ id: t.agentContextDocs.agentId })
      .from(t.agentContextDocs)
      .innerJoin(t.agents, eq(t.agentContextDocs.agentId, t.agents.id))
      .where(
        and(
          eq(t.agentContextDocs.repoId, repoId),
          eq(t.agentContextDocs.path, path),
          eq(t.agents.workspaceId, ws),
        ),
      );
    const skillRows = await this.db
      .select({ id: t.skillContextDocs.skillId })
      .from(t.skillContextDocs)
      .innerJoin(t.skills, eq(t.skillContextDocs.skillId, t.skills.id))
      .where(
        and(
          eq(t.skillContextDocs.repoId, repoId),
          eq(t.skillContextDocs.path, path),
          eq(t.skills.workspaceId, ws),
        ),
      );
    return { agentIds: agentRows.map((r) => r.id), skillIds: skillRows.map((r) => r.id) };
  }

  /** Raw stored value of the project-context budget setting (any user), or undefined. */
  async budgetSetting(ws: string): Promise<unknown> {
    const rows = await this.db
      .select({ value: t.settings.value })
      .from(t.settings)
      .where(and(eq(t.settings.workspaceId, ws), eq(t.settings.key, 'project_context_budget')));
    return rows[0]?.value;
  }
}
