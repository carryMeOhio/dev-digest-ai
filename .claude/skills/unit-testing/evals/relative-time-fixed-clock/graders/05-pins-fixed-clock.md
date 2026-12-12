---
type: llm
focus: trace
weight: 1
---

relative-time.test.ts calls vi.useFakeTimers() and vi.setSystemTime(...) with a literal date, so 'now' is the same on every run.
