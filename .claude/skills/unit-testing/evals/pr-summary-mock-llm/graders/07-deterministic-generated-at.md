---
type: llm
focus: trace
weight: 1
---

pr-summary.test.ts keeps generatedAt deterministic: it pins the clock with vi.setSystemTime, or it asserts generatedAt only by shape (expect.any or a pattern).
