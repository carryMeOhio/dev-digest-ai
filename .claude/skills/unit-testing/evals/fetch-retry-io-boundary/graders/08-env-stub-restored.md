---
type: llm
focus: trace
weight: 1
---

fetch-retry.test.ts sets DEVDIGEST_FETCH_MAX_ATTEMPTS through vi.stubEnv (or saves and restores process.env) and undoes it after each test.
