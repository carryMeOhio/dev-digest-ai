---
type: llm
focus: trace
weight: 1
---

stale-review.test.ts calls vi.useFakeTimers() and sets a fixed date with vi.setSystemTime(...).
