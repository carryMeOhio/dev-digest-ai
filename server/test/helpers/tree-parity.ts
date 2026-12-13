import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

function walk(root: string, rel = ''): string[] {
  const out: string[] = [];
  for (const name of readdirSync(path.join(root, rel))) {
    const r = rel ? `${rel}/${name}` : name;
    if (statSync(path.join(root, r)).isDirectory()) out.push(...walk(root, r));
    else out.push(r);
  }
  return out.sort();
}

/** Relative paths that differ byte-for-byte or exist on only one side. */
export function treeDiff(a: string, b: string): string[] {
  const fa = new Set(walk(a));
  const fb = new Set(walk(b));
  const bad: string[] = [];
  for (const f of new Set([...fa, ...fb])) {
    if (!fa.has(f) || !fb.has(f)) bad.push(f);
    else if (!readFileSync(path.join(a, f)).equals(readFileSync(path.join(b, f)))) bad.push(f);
  }
  return bad.sort();
}
