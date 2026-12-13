# Gate 1 architecture review
**Verdict:** OK (0 CRITICAL, 1 WARNING, 2 SUGGESTION). 108 files reviewed.
- [WARNING] S7: eval imports reviews/diff-loader.ts and reviews/skills.ts (and a type from agents/repository.ts) directly: case-service.ts:10, run-executor.ts:5, run-service.ts:11, reviews/skills.ts:1. Fix: add reviews/public.ts re-exporting diffFromPrFiles, activeSkills, skillBlock; import from it (pattern: intent/public.ts).
- [SUGGESTION] EvalsTab.tsx:9-13: CaseRow, ConfirmDialog, EvalCaseEditor have only one consumer; colocate under EvalsTab/_components/ or document second consumer.
- [SUGGESTION] CostCell.tsx:7: hard-coded aria-label "cost unknown" bypasses next-intl.
- Not decided by reviewer: AgentsRepository.deleteById deleting eval_cases (REC4) - design call; W8 not fully checked (JSX logic in large components).
(Condensed from the subagent's hand-back.)
