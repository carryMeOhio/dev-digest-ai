/** Pure helpers for RunReviewDropdown. */

export type StartMode = "none" | "single" | "multi";

/** Which start path the picker takes for N checked agents. */
export function startMode(count: number): StartMode {
  if (count <= 0) return "none";
  return count === 1 ? "single" : "multi";
}

/** Ids pre-checked when the picker opens: every enabled agent. */
export function initialChecked(agents: { id: string; enabled: boolean }[]): Set<string> {
  return new Set(agents.filter((a) => a.enabled).map((a) => a.id));
}
