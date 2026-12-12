import type { AgentCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

const STALE_REVIEW_PROMPT = `Write unit tests for the \`isReviewStale\` function. Return the complete test file in your response; do not create any actual files.

Input file: stale-review.ts

\`\`\`ts
${fx("stale-review.ts")}
\`\`\``;

export const cases: AgentCase[] = [
  {
    name: "isReviewStale tests use a fixed clock, restore timers, run the real function and open with a Covers block",
    kind: "quality",
    prompt: STALE_REVIEW_PROMPT,
    practices: [
      "the returned test file calls vi.useFakeTimers() and sets a fixed date with vi.setSystemTime(...)",
      "the returned test file calls vi.useRealTimers() inside an afterEach block",
      "the returned test file does not mock isReviewStale or its module; it imports and runs the real function",
      "the returned test file begins with a `// Covers:` comment block before any imports or code",
    ],
    threshold: 0.75,
    maxTurns: 12,
  },
];
