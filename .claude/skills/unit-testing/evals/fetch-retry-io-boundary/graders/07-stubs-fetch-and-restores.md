---
type: llm
focus: trace
weight: 1
---

fetch-retry.test.ts replaces global fetch (vi.stubGlobal or vi.spyOn) and restores it after each test (vi.unstubAllGlobals / vi.restoreAllMocks).
