export interface Config {
  apiUrl: string;
  timeoutMs: number;
}

const DEFAULT_API_URL = 'http://localhost:3001';
const DEFAULT_TIMEOUT_MS = 15000;

/** Reads DEVDIGEST_API_URL / DEVDIGEST_API_TIMEOUT_MS. Invalid values fall back to defaults. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const rawUrl = env.DEVDIGEST_API_URL?.trim();
  const apiUrl = (rawUrl || DEFAULT_API_URL).replace(/\/+$/, '');
  const t = Number(env.DEVDIGEST_API_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(t) && t > 0 ? Math.floor(t) : DEFAULT_TIMEOUT_MS;
  return { apiUrl, timeoutMs };
}
