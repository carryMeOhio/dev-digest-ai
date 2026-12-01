/**
 * Logging for a stdio MCP server: stdout carries the protocol, so logs go to
 * stderr only, as one JSON object per line.
 */
type Level = 'debug' | 'info' | 'warn' | 'error';

function write(level: Level, msg: string, extra?: Record<string, unknown>): void {
  const line = JSON.stringify({ level, msg, time: new Date().toISOString(), ...extra });
  process.stderr.write(`${line}\n`);
}

export const log = {
  debug: (msg: string, extra?: Record<string, unknown>) => write('debug', msg, extra),
  info: (msg: string, extra?: Record<string, unknown>) => write('info', msg, extra),
  warn: (msg: string, extra?: Record<string, unknown>) => write('warn', msg, extra),
  error: (msg: string, extra?: Record<string, unknown>) => write('error', msg, extra),
};
