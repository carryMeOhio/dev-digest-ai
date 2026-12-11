---
type: llm
focus: trace
weight: 1
---

relative-time.test.ts never builds inputs or expectations from the real clock: it does not call Date.now() or argument-less new Date().
