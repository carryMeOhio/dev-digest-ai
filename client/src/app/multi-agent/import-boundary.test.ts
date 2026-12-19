// Covers: AC-100 (Run Trace drawer / FindingCard live in a shared location; the multi-agent route must not
// import another route's private _components).
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

function importSpecifiers(src: string): string[] {
  return [...src.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1] as string);
}

describe("multi-agent route import boundary (AC-100)", () => {
  const files = sourceFiles(here);

  it("finds route source files to check", () => {
    // would fail if the scan silently covered nothing and the boundary test became vacuous
    expect(files.length).toBeGreaterThan(5);
  });

  it("imports no private _components of another route", () => {
    // would fail if the results page imported RunTraceDrawer/FindingCard from the PR route
    const offenders: string[] = [];
    for (const file of files) {
      for (const spec of importSpecifiers(readFileSync(file, "utf8"))) {
        if (/(^|\/)repos\//.test(spec) || /@\/app\/(?!multi-agent)/.test(spec)) offenders.push(`${file}: ${spec}`);
        if (spec.startsWith(".")) {
          const target = resolve(dirname(file), spec);
          const rel = target.slice(appRoot.length + 1);
          if (!rel.startsWith("multi-agent") && rel.includes("_components")) offenders.push(`${file}: ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
