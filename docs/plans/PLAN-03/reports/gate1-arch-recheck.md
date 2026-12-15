# Gate 1 architecture re-check (after fix-2)
**Verdict:** OK (1 WARNING residual, 0 CRITICAL).
- Original WARNING fixed: eval/* imports reviews only via reviews/public.ts (3 pure re-exports); no eval file imports agents/repository any more (fix-2 note was stale). CostCell i18n OK.
- [WARNING residual] reviews/skills.ts:1 `import type { LinkedSkillRow } from '../agents/repository.js'` - type-only, no runtime edge. Fix direction: agents/public.ts re-export or a minimal structural type for activeSkills.
- Not re-checked: EvalsTab colocation suggestion, W8, deleteById cascade design call.
