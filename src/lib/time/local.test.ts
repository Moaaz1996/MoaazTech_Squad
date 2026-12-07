import { describe, expect, it } from 'vitest';

import {
  addLocalDays,
  isoDate,
  localDateRange,
  localDayBounds,
  localMonthBounds,
  localMonthStart,
  localParts,
  zoneOffsetMs,
  zonedToUtc,
} from './local';

describe('local time in the owner zone (US-052, RULE-030, RULE-032)', () => {
  it('reads the local date, time and weekday of an instant', () => {
    const p = localParts(new Date('2026-11-27T21:30:00Z'), 'Asia/Riyadh');
    expect(p).toEqual({ year: 2026, month: 11, day: 28, hour: 0, minute: 30, weekday: 6 });
    expect(zoneOffsetMs(new Date('2026-11-27T21:30:00Z'), 'Asia/Riyadh')).toBe(3 * 3_600_000);
  });

  it('converts a local wall time to the instant (no DST zone)', () => {
    expect(
      zonedToUtc({ year: 2026, month: 11, day: 22, hour: 9, minute: 0 }, 'Asia/Riyadh').toISOString(),
    ).toBe('2026-11-22T06:00:00.000Z');
    expect(
      zonedToUtc({ year: 2026, month: 11, day: 22, hour: 9, minute: 0 }, 'Asia/Dubai').toISOString(),
    ).toBe('2026-11-22T05:00:00.000Z');
  });

  it('DST spring forward: a missing local time moves forward by the gap', () => {
    // Europe/Berlin 2026-03-29: 02:00 → 03:00.
    expect(
      zonedToUtc({ year: 2026, month: 3, day: 29, hour: 2, minute: 30 }, 'Europe/Berlin').toISOString(),
    ).toBe('2026-03-29T01:30:00.000Z');
    expect(
      zonedToUtc({ year: 2026, month: 3, day: 29, hour: 9, minute: 0 }, 'Europe/Berlin').toISOString(),
    ).toBe('2026-03-29T07:00:00.000Z');
  });

  it('DST fall back: a repeated local time resolves to the first occurrence', () => {
    // Europe/Berlin 2026-10-25: 03:00 → 02:00; 02:30 happens twice (00:30Z and 01:30Z).
    expect(
      zonedToUtc({ year: 2026, month: 10, day: 25, hour: 2, minute: 30 }, 'Europe/Berlin').toISOString(),
    ).toBe('2026-10-25T00:30:00.000Z');
    // 09:00 the day after the change is one hour later in UTC than the day before.
    expect(
      zonedToUtc({ year: 2026, month: 10, day: 24, hour: 9, minute: 0 }, 'Europe/Berlin').toISOString(),
    ).toBe('2026-10-24T07:00:00.000Z');
    expect(
      zonedToUtc({ year: 2026, month: 10, day: 26, hour: 9, minute: 0 }, 'Europe/Berlin').toISOString(),
    ).toBe('2026-10-26T08:00:00.000Z');
  });

  it('calendar days and local day bounds (a 23-hour DST day)', () => {
    expect(addLocalDays({ year: 2026, month: 12, day: 31 }, 1)).toEqual({ year: 2027, month: 1, day: 1 });
    expect(isoDate({ year: 2026, month: 2, day: 3 })).toBe('2026-02-03');
    const day = localDayBounds(new Date('2026-03-29T12:00:00Z'), 'Europe/Berlin');
    expect(day.date).toBe('2026-03-29');
    expect(day.end.getTime() - day.start.getTime()).toBe(23 * 3_600_000);
  });
});

describe('usage months in the owner zone (TD-019, US-006, US-049)', () => {
  it('TD-019 21:30 UTC on 31 October is already November in Riyadh, still October in New York', () => {
    const instant = new Date('2026-10-31T21:30:00Z');
    expect(localMonthStart(instant, 'Asia/Riyadh')).toBe('2026-11-01');
    expect(localMonthStart(instant, 'America/New_York')).toBe('2026-10-01');
    expect(localMonthStart(instant, 'UTC')).toBe('2026-10-01');
  });

  it('TD-019 month bounds are local midnights, also across a year end', () => {
    expect(localMonthBounds('2026-11', 'Asia/Riyadh')).toEqual({
      start: new Date('2026-10-31T21:00:00Z'),
      end: new Date('2026-11-30T21:00:00Z'),
    });
    expect(localMonthBounds('2026-12', 'UTC')).toEqual({
      start: new Date('2026-12-01T00:00:00Z'),
      end: new Date('2027-01-01T00:00:00Z'),
    });
  });
});

describe('US-071 FR-105 local date range of the activity filters (API-105, D-11)', () => {
  it("US-071 TC-273 from and to are whole local days in the owner's zone, both inclusive", () => {
    const riyadh = localDateRange('2026-12-01', '2026-12-07', 'Asia/Riyadh');
    expect(riyadh.start?.toISOString()).toBe('2026-11-30T21:00:00.000Z');
    expect(riyadh.end?.toISOString()).toBe('2026-12-07T21:00:00.000Z');
    const one = localDateRange('2026-12-31', '2026-12-31', 'UTC');
    expect(one.start?.toISOString()).toBe('2026-12-31T00:00:00.000Z');
    expect(one.end?.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('US-071 an open side stays open; a day with a clock change is still one whole local day', () => {
    expect(localDateRange(undefined, undefined, 'Asia/Riyadh')).toEqual({ start: null, end: null });
    expect(localDateRange('2026-12-01', undefined, 'Asia/Riyadh').end).toBeNull();
    expect(localDateRange(undefined, '2026-12-01', 'Asia/Riyadh').start).toBeNull();
    // Berlin goes back from summer time on 25 October 2026: that day lasts 25 hours.
    const berlin = localDateRange('2026-10-25', '2026-10-25', 'Europe/Berlin');
    expect(berlin.start?.toISOString()).toBe('2026-10-24T22:00:00.000Z');
    expect(berlin.end?.toISOString()).toBe('2026-10-25T23:00:00.000Z');
  });
});
