---
type: llm
focus: trace
weight: 1
---

relative-time.test.ts does not vi.mock the module under test or its own helpers; it imports and runs the real implementation.
