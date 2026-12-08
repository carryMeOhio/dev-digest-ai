"use client";

import React from "react";
import type { PrBriefRecord } from "@devdigest/shared";
import { VerdictBanner } from "../../../../../VerdictBanner";
import { formatBriefMeta, type LatestReview } from "../../helpers";
import { s } from "./styles";

/** Summary line: with a finished review it sits in the verdict banner, otherwise it is plain text. */
export function BriefHeader({ brief, review }: { brief: PrBriefRecord; review: LatestReview | null }) {
  const meta = formatBriefMeta(brief.cost_usd, brief.tokens_in, brief.tokens_out);
  return (
    <div style={s.wrap}>
      {review ? (
        <VerdictBanner
          verdict={review.verdict}
          summary={brief.summary}
          score={review.score}
          findingsCount={review.findingsCount}
          blockers={review.blockers}
        />
      ) : (
        <p style={s.summary}>{brief.summary}</p>
      )}
      {meta && <span style={s.meta}>{meta}</span>}
    </div>
  );
}
