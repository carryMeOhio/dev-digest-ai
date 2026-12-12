const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
];

export function formatRelativeTime(iso: string, locale = 'en'): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) throw new RangeError(`Invalid timestamp: ${iso}`);
  const diffSec = Math.round((then - Date.now()) / 1000);
  if (Math.abs(diffSec) < 45) return 'just now';
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, secs] of UNITS) {
    if (Math.abs(diffSec) >= secs) return rtf.format(Math.round(diffSec / secs), unit);
  }
  return rtf.format(diffSec, 'second');
}

export function isStale(iso: string, maxAgeMs: number): boolean {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return true;
  return Date.now() - then > maxAgeMs;
}
