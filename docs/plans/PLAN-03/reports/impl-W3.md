# Implementation Report: PLAN-03 W3
**Status:** PARTIAL (S9, S10 DONE; S11 code written, breaks existing tests)
## Blockers
- client FindingsPanel.test.tsx: 8 tests fail "No QueryClient set" because EvalCaseAction (S11) calls useMutation; no QueryClientProvider in that test. Plan says escalate, not edit tests.
  Options: (a) wrap existing FindingsPanel/FindingCard tests in QueryClientWrapper or mock @/lib/hooks/eval; (b) redesign EvalCaseAction to avoid useMutation at render.
- BriefCard.test.tsx: 3 timeouts, probably load-related (unconfirmed).
- 2 of 4 failing test files not identified (output truncated); needs a re-run with full output.
Typecheck passes. Files per scope; no out-of-wave edits. (Condensed from the subagent's hand-back.)
