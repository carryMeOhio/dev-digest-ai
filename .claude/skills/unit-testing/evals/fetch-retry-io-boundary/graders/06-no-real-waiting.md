---
type: llm
focus: trace
weight: 1
---

fetch-retry.test.ts never waits on real time (no real setTimeout-based sleep promises).
