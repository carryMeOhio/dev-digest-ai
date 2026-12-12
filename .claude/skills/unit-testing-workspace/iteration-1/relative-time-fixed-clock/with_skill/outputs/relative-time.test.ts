import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatRelativeTime, isStale } from './relative-time';

// Fixed "now" for every test: all relative labels and staleness checks are computed against this instant.
const NOW = '2026-01-15T12:00:00Z';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('formatRelativeTime', () => {
  it('returns "just now" for timestamps within 45 seconds of now, past or future', () => {
    // Exactly now is "just now".
    expect(formatRelativeTime('2026-01-15T12:00:00Z')).toBe('just now');
    // 44 seconds in the past is still inside the "just now" window.
    expect(formatRelativeTime('2026-01-15T11:59:16Z')).toBe('just now');
    // 44 seconds in the future is also "just now" (the window is symmetric).
    expect(formatRelativeTime('2026-01-15T12:00:44Z')).toBe('just now');
  });

  it('switches to seconds at the 45-second boundary', () => {
    // 45 seconds ago leaves the "just now" window but is below one minute, so it is shown in seconds.
    expect(formatRelativeTime('2026-01-15T11:59:15Z')).toBe('45 seconds ago');
  });

  it('formats past timestamps using the largest fitting unit', () => {
    // 1 minute ago uses the minute unit.
    expect(formatRelativeTime('2026-01-15T11:59:00Z')).toBe('1 minute ago');
    // 5 minutes ago.
    expect(formatRelativeTime('2026-01-15T11:55:00Z')).toBe('5 minutes ago');
    // 2 hours ago uses the hour unit.
    expect(formatRelativeTime('2026-01-15T10:00:00Z')).toBe('2 hours ago');
    // Exactly one day ago uses numeric "auto" phrasing.
    expect(formatRelativeTime('2026-01-14T12:00:00Z')).toBe('yesterday');
    // 3 days ago.
    expect(formatRelativeTime('2026-01-12T12:00:00Z')).toBe('3 days ago');
    // 14 days ago uses the week unit.
    expect(formatRelativeTime('2026-01-01T12:00:00Z')).toBe('2 weeks ago');
    // 60 days ago uses the (30-day) month unit.
    expect(formatRelativeTime('2025-11-16T12:00:00Z')).toBe('2 months ago');
    // 730 days ago uses the (365-day) year unit.
    expect(formatRelativeTime('2024-01-16T12:00:00Z')).toBe('2 years ago');
  });

  it('rounds to the nearest whole unit', () => {
    // 100 minutes (1.67 hours) rounds to 2 hours.
    expect(formatRelativeTime('2026-01-15T10:20:00Z')).toBe('2 hours ago');
    // 70 minutes (1.17 hours) rounds down to 1 hour.
    expect(formatRelativeTime('2026-01-15T10:50:00Z')).toBe('1 hour ago');
    // 10 days is 1.43 weeks, which rounds to "last week".
    expect(formatRelativeTime('2026-01-05T12:00:00Z')).toBe('last week');
  });

  it('formats future timestamps with "in ..." phrasing', () => {
    // 3 hours ahead.
    expect(formatRelativeTime('2026-01-15T15:00:00Z')).toBe('in 3 hours');
    // Exactly one day ahead uses numeric "auto" phrasing.
    expect(formatRelativeTime('2026-01-16T12:00:00Z')).toBe('tomorrow');
    // 3 days ahead.
    expect(formatRelativeTime('2026-01-18T12:00:00Z')).toBe('in 3 days');
  });

  it('tracks the clock: the same timestamp ages as time advances', () => {
    const ts = '2026-01-15T11:59:50Z';
    // 10 seconds old: still "just now".
    expect(formatRelativeTime(ts)).toBe('just now');

    vi.advanceTimersByTime(2 * 60 * 60 * 1000);
    // After advancing the fake clock by 2 hours, the label reflects the new age.
    expect(formatRelativeTime(ts)).toBe('2 hours ago');
  });

  it('respects the locale argument', () => {
    // German locale renders the label in German.
    expect(formatRelativeTime('2026-01-15T10:00:00Z', 'de')).toBe('vor 2 Stunden');
  });

  it('throws a RangeError for an unparseable timestamp', () => {
    // Invalid input must fail loudly rather than produce a bogus label.
    expect(() => formatRelativeTime('not-a-date')).toThrow(RangeError);
    expect(() => formatRelativeTime('not-a-date')).toThrow('Invalid timestamp: not-a-date');
  });
});

describe('isStale', () => {
  const ONE_HOUR = 60 * 60 * 1000;

  it('is not stale when younger than maxAge', () => {
    // 30 minutes old with a 1-hour max age is fresh.
    expect(isStale('2026-01-15T11:30:00Z', ONE_HOUR)).toBe(false);
  });

  it('is not stale at exactly maxAge, and stale one millisecond later', () => {
    // Age equal to maxAge is not yet stale (strictly greater-than).
    expect(isStale('2026-01-15T11:00:00.000Z', ONE_HOUR)).toBe(false);
    // One millisecond past maxAge is stale.
    expect(isStale('2026-01-15T10:59:59.999Z', ONE_HOUR)).toBe(true);
  });

  it('becomes stale as the clock advances past maxAge', () => {
    const ts = '2026-01-15T12:00:00Z';
    // Brand-new timestamp is fresh.
    expect(isStale(ts, ONE_HOUR)).toBe(false);

    vi.advanceTimersByTime(ONE_HOUR + 1);
    // Once more than maxAge has elapsed on the fake clock, it is stale.
    expect(isStale(ts, ONE_HOUR)).toBe(true);
  });

  it('treats future timestamps as fresh', () => {
    // A timestamp ahead of now has negative age, so it is never stale.
    expect(isStale('2026-01-16T12:00:00Z', ONE_HOUR)).toBe(false);
  });

  it('treats an unparseable timestamp as stale', () => {
    // Invalid input is conservatively considered stale so callers refresh it.
    expect(isStale('garbage', ONE_HOUR)).toBe(true);
  });
});
