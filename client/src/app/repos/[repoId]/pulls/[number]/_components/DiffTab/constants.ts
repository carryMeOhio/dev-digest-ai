import type { SmartDiffRole } from "@devdigest/shared";

/** URL search param holding the diff order (absent = smart). */
export const ORDER_PARAM = "order";

/** Value of ORDER_PARAM for GitHub's original file order. */
export const ORIGINAL_ORDER = "original";

/** Group order, most to least review-relevant (matches the server). */
export const ROLE_ORDER: readonly SmartDiffRole[] = ["core", "tests", "wiring", "docs", "boilerplate"];

/** Per-role colour + i18n keys (under `prReview.smartDiff`). */
export const ROLE_META: Record<
  SmartDiffRole,
  { color: string; labelKey: string; descriptionKey: string }
> = {
  core: { color: "var(--info)", labelKey: "coreLabel", descriptionKey: "coreDescription" },
  tests: { color: "var(--ok)", labelKey: "testsLabel", descriptionKey: "testsDescription" },
  wiring: { color: "var(--warn)", labelKey: "wiringLabel", descriptionKey: "wiringDescription" },
  docs: { color: "var(--accent)", labelKey: "docsLabel", descriptionKey: "docsDescription" },
  boilerplate: {
    color: "var(--text-muted)",
    labelKey: "boilerplateLabel",
    descriptionKey: "boilerplateDescription",
  },
};
