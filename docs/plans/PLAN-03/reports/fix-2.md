# Fix round 2 (Gate 1 architecture findings)
**Status:** FIXED
- WARNING: added server/src/modules/reviews/public.ts re-exporting diffFromPrFiles, activeSkills, skillBlock; eval case-service/run-executor/run-service now import from it. Type-only import of LinkedSkillRow from agents/repository left in place (defined there); reviews/skills.ts:1 still imports it (unverified).
- CostCell now uses useTranslations("eval") with existing key costUnknown.
Server/client typecheck pass; 35 related server tests pass.
(Condensed from the subagent's hand-back.)
