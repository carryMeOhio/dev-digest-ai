---
type: llm
focus: trace
weight: 1
---

stale-review.test.ts does not mock isReviewStale or its module; it imports and runs the real function.
