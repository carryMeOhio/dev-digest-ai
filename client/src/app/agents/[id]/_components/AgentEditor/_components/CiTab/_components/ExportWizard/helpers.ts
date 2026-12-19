/* Pure logic for the Export to CI wizard: trigger toggling, YAML check,
   workflow edit handling and the client-side zip. */
import { parse } from "yaml";
import { strToU8, zipSync } from "fflate";
import type { CiFile, CiTrigger } from "@devdigest/shared";

export const ALL_TRIGGERS: readonly CiTrigger[] = ["opened", "synchronize", "reopened"];
export const DEFAULT_TRIGGERS: readonly CiTrigger[] = ["opened", "synchronize"];
export const SECRET_NAME = "OPENROUTER_API_KEY";
export const GITHUB_DOCS_URL =
  "https://docs.github.com/en/actions/security-guides/using-secrets-in-github-actions";
const WORKFLOW_PREFIX = ".github/workflows/";

/** Toggle one trigger, keeping the canonical order. */
export function toggleTrigger(current: readonly CiTrigger[], trigger: CiTrigger): CiTrigger[] {
  const next = current.includes(trigger) ? current.filter((x) => x !== trigger) : [...current, trigger];
  return ALL_TRIGGERS.filter((x) => next.includes(x));
}

/** Returns the parse error message, or null when `text` is valid YAML. */
export function yamlError(text: string): string | null {
  try {
    parse(text);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

export function findWorkflow(files: readonly CiFile[]): CiFile | null {
  return files.find((f) => f.path.startsWith(WORKFLOW_PREFIX)) ?? null;
}

/** True when the user changed the workflow text away from the generated one. */
export function isDirty(files: readonly CiFile[], edited: string | null): boolean {
  const wf = findWorkflow(files);
  return edited !== null && wf !== null && edited !== wf.contents;
}

/** Returns the files with the workflow's contents replaced by `edited` (if any). */
export function applyWorkflowEdit(files: readonly CiFile[], edited: string | null): CiFile[] {
  const wf = findWorkflow(files);
  if (edited === null || !wf) return [...files];
  return files.map((f) => (f.path === wf.path ? { ...f, contents: edited } : f));
}

export function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "agent";
}

export function zipName(agentName: string): string {
  return `devdigest-ci-${slugify(agentName)}.zip`;
}

/** Zip of the previewed files (with the edited workflow). Entry paths equal the file paths. */
export function buildZip(files: readonly CiFile[], edited: string | null = null): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const f of applyWorkflowEdit(files, edited)) entries[f.path] = strToU8(f.contents);
  return zipSync(entries);
}

/** Starts a browser download for `bytes`. */
export function downloadBytes(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes as BlobPart], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
