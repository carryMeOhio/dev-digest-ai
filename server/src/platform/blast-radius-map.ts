import type { BlastCaller, BlastRadiusResponse, DownstreamImpact } from '@devdigest/shared';
import type { BlastResult } from '../modules/repo-intel/types.js';

const byString = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Pure mapper: the repo-intel facade's `BlastResult` -> the `BlastRadiusResponse`
 * contract. Nothing is recomputed; callers are grouped by the changed symbol
 * they reach (`viaSymbol`), and endpoints/crons are attributed through the
 * caller file's precomputed facts.
 *
 * Note: `viaSymbol` is only a name, so two changed symbols that share a name in
 * different files merge into one downstream entry.
 */
export function toBlastRadiusResponse(result: BlastResult, callerCap: number): BlastRadiusResponse {
  const bySymbol = new Map<string, { callers: BlastCaller[]; seen: Set<string>; eps: Set<string>; crons: Set<string> }>();

  for (const c of result.callers) {
    let entry = bySymbol.get(c.viaSymbol);
    if (!entry) {
      entry = { callers: [], seen: new Set(), eps: new Set(), crons: new Set() };
      bySymbol.set(c.viaSymbol, entry);
    }
    const key = `${c.file}|${c.symbol}|${c.line}`;
    if (!entry.seen.has(key)) {
      entry.seen.add(key);
      entry.callers.push({ name: c.symbol, file: c.file, line: c.line });
    }
    const facts = result.factsByFile?.[c.file];
    for (const e of facts?.endpoints ?? []) entry.eps.add(e);
    for (const cr of facts?.crons ?? []) entry.crons.add(cr);
  }

  const downstream: DownstreamImpact[] = [...bySymbol.entries()]
    .map(([symbol, e]) => ({
      symbol,
      callers: e.callers,
      endpoints_affected: [...e.eps].sort(byString),
      crons_affected: [...e.crons].sort(byString),
    }))
    .sort((a, b) => b.callers.length - a.callers.length || byString(a.symbol, b.symbol));

  const attributed = new Set(downstream.flatMap((d) => d.endpoints_affected));
  const unattributed = [...new Set(result.impactedEndpoints)]
    .filter((e) => !attributed.has(e))
    .sort(byString);

  const stats = {
    symbols: result.changedSymbols.length,
    callers: downstream.reduce((n, d) => n + d.callers.length, 0),
    endpoints: new Set([...attributed, ...unattributed]).size,
    crons: new Set(downstream.flatMap((d) => d.crons_affected)).size,
  };

  return {
    blast: {
      changed_symbols: result.changedSymbols.map((s) => ({ name: s.name, file: s.file, kind: s.kind })),
      downstream,
      summary: `${stats.symbols} changed symbols, ${stats.callers} callers, ${stats.endpoints} endpoints, ${stats.crons} crons affected.`,
    },
    stats,
    unattributed_endpoints: unattributed,
    degraded: result.degraded ?? false,
    reason: result.reason ?? null,
    truncated: result.truncated ?? false,
    caller_cap: callerCap,
  };
}
