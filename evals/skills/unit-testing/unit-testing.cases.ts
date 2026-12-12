import type { SkillCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

const STALE_REVIEW_PROMPT = `Write unit tests for the \`isReviewStale\` function

Input file: stale-review.ts

\`\`\`ts
${fx("stale-review.ts")}
\`\`\`

Reply with the complete contents of stale-review.test.ts.`;

const RELATIVE_TIME_PROMPT = `Write unit tests for relative-time.ts (it's in the current directory, inside the server package). Put them next to it as relative-time.test.ts and make sure they pass with vitest.

Input file: relative-time.ts

\`\`\`ts
${fx("relative-time.ts")}
\`\`\`

Reply with the complete contents of relative-time.test.ts.`;

export const cases: SkillCase[] = [
  {
    name: "isReviewStale test pins a fixed clock, restores timers and comments every assertion",
    kind: "quality",
    prompt: STALE_REVIEW_PROMPT,
    practices: [
      "stale-review.test.ts runs under vitest with at least one test and every test passes",
      "stale-review.test.ts calls vi.useFakeTimers() and sets a fixed date with vi.setSystemTime(...)",
      "stale-review.test.ts calls vi.useRealTimers() inside an afterEach block",
      "stale-review.test.ts does not mock isReviewStale or its module; it imports and runs the real function",
      "every expect statement in stale-review.test.ts is directly preceded by a comment that describes the expected behaviour",
    ],
  },
  {
    name: "relative-time tests are hermetic: fixed clock, no snapshots, no wall-clock inputs",
    kind: "quality",
    prompt: RELATIVE_TIME_PROMPT,
    practices: [
      "relative-time.test.ts runs under vitest with at least one test and every test passes",
      "relative-time.test.ts contains no toMatchSnapshot or toMatchInlineSnapshot calls",
      "at least 80% of expect(...) statements in relative-time.test.ts are directly preceded (within their assertion group) by a comment that states the expected behaviour",
      "relative-time.test.ts does not vi.mock the module under test or its own helpers; it imports and runs the real implementation",
      "relative-time.test.ts calls vi.useFakeTimers() and vi.setSystemTime(...) with a literal date, so 'now' is the same on every run",
      "relative-time.test.ts restores real timers with vi.useRealTimers() in an afterEach (or afterAll) hook",
      "relative-time.test.ts never builds inputs or expectations from the real clock: it does not call Date.now() or argument-less new Date()",
    ],
  },
];
