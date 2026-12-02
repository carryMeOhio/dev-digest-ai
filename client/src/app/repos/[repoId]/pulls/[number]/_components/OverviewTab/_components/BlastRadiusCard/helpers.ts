import type { DownstreamImpact } from "@devdigest/shared";
import { MAX_GRAPH_NODES, MAX_LABEL_LEN } from "./constants";

/** Mermaid entity codes for characters that can break out of a quoted label.
    `#` must be escaped first because every code itself starts with `#`. */
const LABEL_ESCAPES: Array<[RegExp, string]> = [
  [/#/g, "#35;"],
  [/"/g, "#quot;"],
  [/</g, "#lt;"],
  [/>/g, "#gt;"],
  [/`/g, "#96;"],
  [/\|/g, "#124;"],
];

/** Make repo-derived text safe inside a double-quoted mermaid label:
    newlines/control chars become spaces, length is capped, then the
    structural characters are entity-escaped. */
export function escapeMermaidLabel(raw: string, maxLen: number = MAX_LABEL_LEN): string {
  // eslint-disable-next-line no-control-regex
  let text = raw.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim();
  if (text.length > maxLen) text = `${text.slice(0, Math.max(0, maxLen - 1))}…`;
  for (const [re, code] of LABEL_ESCAPES) text = text.replace(re, code);
  return text;
}

/**
 * `flowchart LR` source for the Graph view: changed symbol -> callers, and
 * changed symbol -> the endpoints / crons reached through its callers.
 * Ids are generated (`n0`, `n1`, …) so repo text never reaches an id slot;
 * shared endpoint/cron nodes are deduplicated; the node total is capped.
 * Returns "" when there is nothing to draw.
 */
export function buildBlastMermaid(
  downstream: DownstreamImpact[],
  maxNodes: number = MAX_GRAPH_NODES,
): string {
  if (downstream.length === 0) return "";
  const lines: string[] = ["flowchart LR"];
  const ids = new Map<string, string>();
  let count = 0;

  /** Returns the node id, creating it if there is room; null when capped. */
  const node = (key: string, label: string, shape: "box" | "round" | "stadium"): string | null => {
    const existing = ids.get(key);
    if (existing) return existing;
    if (count >= maxNodes) return null;
    const id = `n${count++}`;
    ids.set(key, id);
    const text = `"${escapeMermaidLabel(label)}"`;
    lines.push(
      shape === "box" ? `${id}[${text}]` : shape === "round" ? `${id}(${text})` : `${id}([${text}])`,
    );
    return id;
  };

  for (const d of downstream) {
    const sym = node(`s:${d.symbol}`, d.symbol, "box");
    if (!sym) break;
    for (const c of d.callers) {
      const id = node(`c:${c.file}:${c.line}:${c.name}`, `${c.name} ${c.file}:${c.line}`, "round");
      if (id) lines.push(`${sym} --> ${id}`);
    }
    for (const e of d.endpoints_affected) {
      const id = node(`e:${e}`, e, "stadium");
      if (id) lines.push(`${sym} -.-> ${id}`);
    }
    for (const cr of d.crons_affected) {
      const id = node(`k:${cr}`, cr, "stadium");
      if (id) lines.push(`${sym} -.-> ${id}`);
    }
  }
  return lines.join("\n");
}

export type IndexNotice = "partial" | "failed" | "degraded" | "unindexed" | "disabled";

interface IndexNoticeInput {
  /** Index status from `GET /repos/:id/index-state` (undefined while loading / on error). */
  state?: { status: string; degradedReason?: string; reason?: string } | null;
  /** `degraded` / `reason` from the blast-radius response. */
  degraded: boolean;
  reason: string | null;
}

/** Which caveat (if any) to show next to the data. Never hides the data itself. */
export function indexNotice({ state, degraded, reason }: IndexNoticeInput): IndexNotice | null {
  const why = state?.degradedReason ?? state?.reason ?? reason;
  if (why === "flag_off") return "disabled";
  if (state?.status === "failed") return "failed";
  if (state?.status === "degraded" && why === "no_data") return "unindexed";
  if (!state && degraded && reason === "no_data") return "unindexed";
  if (state?.status === "partial") return "partial";
  if (degraded || state?.status === "degraded") return "degraded";
  return null;
}
