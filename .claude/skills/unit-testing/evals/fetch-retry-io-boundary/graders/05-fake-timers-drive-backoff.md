---
type: llm
focus: trace
weight: 1
---

fetch-retry.test.ts uses fake timers and advances them (advanceTimersByTime(Async) or runAllTimers(Async)) to drive the backoff.
