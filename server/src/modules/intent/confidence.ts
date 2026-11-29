import type { IntentConfidence } from '@devdigest/shared';
import { MEDIUM_BODY_MIN_CHARS } from './constants.js';

export interface ConfidenceEvidence {
  /** Fetched issues that have a non-empty body. */
  issuesWithBody: number[];
  /** Number of fetched docs. */
  docsFetched: number;
  /** Length of the (comment-stripped) PR description. */
  bodyLength: number;
  /** Whether any linked issue/doc was referenced at all (fetched or not). */
  anyLinkReferenced: boolean;
  /** The model's own confidence; it can only LOWER the rubric result. */
  selfConfidence: IntentConfidence;
}

const RANK: Record<IntentConfidence, number> = { low: 0, medium: 1, high: 2 };

function min(a: IntentConfidence, b: IntentConfidence): IntentConfidence {
  return RANK[a] <= RANK[b] ? a : b;
}

/**
 * Deterministic confidence rubric.
 *   high:   a fetched issue with a body, or a fetched doc
 *   medium: a description of at least MEDIUM_BODY_MIN_CHARS
 *   low:    otherwise
 * final = min(rubric, selfConfidence).
 */
export function scoreConfidence(e: ConfidenceEvidence): {
  confidence: IntentConfidence;
  reasons: string[];
} {
  const reasons: string[] = [];
  let rubric: IntentConfidence = 'low';

  for (const n of e.issuesWithBody) reasons.push(`Linked issue #${n} has a body`);
  if (e.docsFetched > 0) {
    reasons.push(e.docsFetched === 1 ? 'Linked plan/spec doc was read' : `${e.docsFetched} linked docs were read`);
  }

  if (e.issuesWithBody.length > 0 || e.docsFetched > 0) {
    rubric = 'high';
  } else if (e.bodyLength >= MEDIUM_BODY_MIN_CHARS) {
    rubric = 'medium';
  }

  if (e.bodyLength === 0) reasons.push('No PR description');
  else if (e.bodyLength >= MEDIUM_BODY_MIN_CHARS) reasons.push('PR description is detailed');
  else reasons.push('PR description is short');

  if (e.issuesWithBody.length === 0 && e.docsFetched === 0) {
    reasons.push(e.anyLinkReferenced ? 'Linked issue or doc could not be read' : 'No linked issue or doc');
  }

  const confidence = min(rubric, e.selfConfidence);
  if (confidence !== rubric) reasons.push(`Model reported ${e.selfConfidence} confidence`);
  return { confidence, reasons };
}
