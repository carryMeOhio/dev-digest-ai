import { createHash } from 'node:crypto';

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

/** Hash of the effective prompt: system prompt plus ordered skill name/body (AC-64). */
export function promptHash(
  systemPrompt: string,
  skills: { name: string; body: string }[],
): string {
  return sha256(JSON.stringify({ s: systemPrompt, k: skills.map((x) => [x.name, x.body]) }));
}

/** Hash of the dataset: sorted "id:version" pairs (AC-65). */
export function datasetVersion(pairs: { id: string; version: number }[]): string {
  return sha256(
    pairs
      .map((p) => `${p.id}:${p.version}`)
      .sort()
      .join('\n'),
  );
}
