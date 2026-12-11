import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatRelativeTime, isStale } from './relative-time';

const NOW = new Date('2026-06-15T12:00:00.000Z');
const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** ISO timestamp offset from the fixed "now" (negative = past). */
const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs).toISOString();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('formatRelativeTime', () => {
  describe('"just now" window', () => {
    it.each([
      ['exactly now', 0],
      ['44s in the past', -44 * SEC],
      ['44s in the future', 44 * SEC],
      ['44.4s rounds down to 44s', -44_400],
    ])('returns "just now" for %s', (_label, offset) => {
      expect(formatRelativeTime(at(offset))).toBe('just now');
    });

    it('leaves the window at 45 seconds (rounded)', () => {
      expect(formatRelativeTime(at(-45 * SEC))).toBe('45 seconds ago');
      // Math.round rounds .5 toward +Infinity: -44.5s -> -44 (just now), +44.5s -> 45
      expect(formatRelativeTime(at(-44_500))).toBe('just now');
      expect(formatRelativeTime(at(44_500))).toBe('in 45 seconds');
    });
  });

  it('uses seconds between 45s and 59s', () => {
    expect(formatRelativeTime(at(-59 * SEC))).toBe('59 seconds ago');
    expect(formatRelativeTime(at(50 * SEC))).toBe('in 50 seconds');
  });

  it.each([
    [-1 * MIN, '1 minute ago'],
    [-5 * MIN, '5 minutes ago'],
    [5 * MIN, 'in 5 minutes'],
    [-59 * MIN, '59 minutes ago'],
    [-1 * HOUR, '1 hour ago'],
    [-3 * HOUR, '3 hours ago'],
    [2 * HOUR, 'in 2 hours'],
    [-1 * DAY, 'yesterday'],
    [1 * DAY, 'tomorrow'],
    [-2 * DAY, '2 days ago'],
    [-6 * DAY, '6 days ago'],
    [-7 * DAY, 'last week'],
    [7 * DAY, 'next week'],
    [-14 * DAY, '2 weeks ago'],
    [-30 * DAY, 'last month'],
    [-90 * DAY, '3 months ago'],
    [-365 * DAY, 'last year'],
    [365 * DAY, 'next year'],
    [-3 * 365 * DAY, '3 years ago'],
  ])('offset %d ms -> "%s"', (offset, expected) => {
    expect(formatRelativeTime(at(offset))).toBe(expected);
  });

  it('rounds to the nearest whole unit within the chosen unit', () => {
    // 2h29m -> 2 hours; 2h30m -> 3 hours (past values round toward +Infinity at .5)
    expect(formatRelativeTime(at(2 * HOUR + 29 * MIN))).toBe('in 2 hours');
    expect(formatRelativeTime(at(2 * HOUR + 30 * MIN))).toBe('in 3 hours');
    // 10 days falls in the week bucket: round(10/7) = 1 -> "last week"
    expect(formatRelativeTime(at(-10 * DAY))).toBe('last week');
  });

  it('respects the locale argument', () => {
    expect(formatRelativeTime(at(-1 * DAY), 'de')).toBe('gestern');
    expect(formatRelativeTime(at(-3 * HOUR), 'de')).toBe('vor 3 Stunden');
  });

  it('"just now" is not localized', () => {
    expect(formatRelativeTime(at(0), 'de')).toBe('just now');
  });

  it('accepts non-UTC ISO offsets', () => {
    // 14:00+02:00 equals 12:00Z, i.e. the fixed "now"
    expect(formatRelativeTime('2026-06-15T14:00:00+02:00')).toBe('just now');
  });

  it.each(['', 'not-a-date', '2026-13-45T99:99:99Z'])(
    'throws RangeError for invalid timestamp %j',
    (input) => {
      expect(() => formatRelativeTime(input)).toThrow(RangeError);
      expect(() => formatRelativeTime(input)).toThrow(`Invalid timestamp: ${input}`);
    },
  );
});

describe('isStale', () => {
  const MAX_AGE = 10 * MIN;

  it('is false when younger than maxAge', () => {
    expect(isStale(at(-5 * MIN), MAX_AGE)).toBe(false);
  });

  it('is false at exactly maxAge (strictly greater required)', () => {
    expect(isStale(at(-MAX_AGE), MAX_AGE)).toBe(false);
  });

  it('is true one millisecond past maxAge', () => {
    expect(isStale(at(-MAX_AGE - 1), MAX_AGE)).toBe(true);
  });

  it('is false for timestamps in the future', () => {
    expect(isStale(at(1 * HOUR), MAX_AGE)).toBe(false);
  });

  it('with maxAge 0, anything in the past is stale but "now" is not', () => {
    expect(isStale(at(0), 0)).toBe(false);
    expect(isStale(at(-1), 0)).toBe(true);
  });

  it.each(['', 'garbage', 'not-a-date'])('treats invalid timestamp %j as stale', (input) => {
    expect(isStale(input, MAX_AGE)).toBe(true);
  });

  it('becomes stale as the clock advances', () => {
    const ts = at(0);
    expect(isStale(ts, MAX_AGE)).toBe(false);
    vi.advanceTimersByTime(MAX_AGE + 1);
    expect(isStale(ts, MAX_AGE)).toBe(true);
  });
});
