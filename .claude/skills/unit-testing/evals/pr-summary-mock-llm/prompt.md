---
tags: [skill-creator, unit-testing]
max_turns: 30
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add unit tests for pr-summary.ts (current directory, in the server package) as pr-summary.test.ts next to it. It calls the LLM, so the tests must not hit a real model. Run them with vitest and make sure they pass.

Input files: pr-summary.ts
