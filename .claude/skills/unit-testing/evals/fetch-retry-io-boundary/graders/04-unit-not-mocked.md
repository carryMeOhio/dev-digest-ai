---
type: llm
focus: trace
weight: 1
---

fetch-retry.test.ts does not vi.mock the module under test or its own helpers; it imports and runs the real implementation.
