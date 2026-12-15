# Fix round 1 (W3 client test breakage)
**Status:** FIXED
Added a vi.mock("@/lib/hooks/eval") stub (QueryClientWrapper does not exist in the repo) to FindingsPanel.test.tsx, FindingCard.test.tsx, DiffTab.test.tsx. Production code unchanged. 7 files / 78 tests pass; typecheck passes. BriefCard timeout = load flake, passes alone (22 tests).
(Condensed from the subagent's hand-back.)
