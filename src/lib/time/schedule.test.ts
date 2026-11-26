import { describe, expect, it } from 'vitest';

import { scheduledInstant } from './local';
import { nextOccurrence, occurrenceOn, scheduleProblem, type Schedule } from './schedule';

const daily = (localTime: string): Schedule => ({
  frequency: 'daily',
  localTime,
  weekdays: [],
  monthDay: null,
});

/** Every run of a schedule between two instants (each run found from the previous one). */
function runsBetween(s: Schedule, zone: string, from: string, to: string): string[] {
  const out: string[] = [];
  let after = new Date(from);
  for (;;) {
    const next = nextOccurrence(s, zone, after);
    if (next.at.getTime() > Date.parse(to)) return out;
    out.push(next.at.toISOString());
    after = next.at;
  }
}

describe('schedules in local time (US-028, US-030; RULE-026, RULE-027)', () => {
  it('TC-094 US-028 monthly day range 1–28: day 28 accepted, day 29 refused', () => {
    const monthly = (monthDay: number | null): Schedule => ({
      frequency: 'monthly',
      localTime: '08:00',
      weekdays: [],
      monthDay,
    });
    expect(scheduleProblem(monthly(28))).toBeNull();
    expect(scheduleProblem(monthly(1))).toBeNull();
    expect(scheduleProblem(monthly(29))).toBe('MONTH_DAY_RANGE');
    expect(scheduleProblem(monthly(31))).toBe('MONTH_DAY_RANGE');
    expect(scheduleProblem(monthly(0))).toBe('MONTH_DAY_RANGE');
    expect(scheduleProblem(monthly(null))).toBe('MONTH_DAY_REQUIRED');
  });

  it('US-028 weekly needs at least one weekday; times are 24-hour HH:mm', () => {
    expect(scheduleProblem({ frequency: 'weekly', localTime: '08:00', weekdays: [], monthDay: null })).toBe(
      'WEEKDAYS_REQUIRED',
    );
    expect(scheduleProblem(daily('24:00'))).toBe('TIME_INVALID');
    expect(() => nextOccurrence(daily('7:00'), 'Asia/Riyadh', new Date('2026-11-26T00:00:00Z'))).toThrow();
  });

  it('daily, weekly and monthly runs follow the owner zone', () => {
    const now = new Date('2026-11-26T06:00:00Z'); // Thursday 09:00 Riyadh
    expect(nextOccurrence(daily('08:00'), 'Asia/Riyadh', now)).toEqual({
      at: new Date('2026-11-27T05:00:00Z'),
      localDate: '2026-11-27',
    });
    expect(nextOccurrence(daily('21:00'), 'Asia/Riyadh', now).at.toISOString()).toBe(
      '2026-11-26T18:00:00.000Z',
    );
    // Weekly on Sunday (0) at 08:00 (US-028 example).
    const sunday: Schedule = { frequency: 'weekly', localTime: '08:00', weekdays: [0], monthDay: null };
    expect(nextOccurrence(sunday, 'Asia/Riyadh', now)).toEqual({
      at: new Date('2026-11-29T05:00:00Z'),
      localDate: '2026-11-29',
    });
    // Monthly on day 28: this month still; after it, next month.
    const monthly: Schedule = { frequency: 'monthly', localTime: '07:30', weekdays: [], monthDay: 28 };
    expect(nextOccurrence(monthly, 'Asia/Riyadh', now).localDate).toBe('2026-11-28');
    expect(nextOccurrence(monthly, 'Asia/Riyadh', new Date('2026-11-28T05:00:00Z')).localDate).toBe(
      '2026-12-28',
    );
  });

  it('TC-098 US-030 time zone change keeps the local time (08:00 Riyadh → 08:00 London)', () => {
    const after = new Date('2026-11-26T12:00:00Z');
    expect(nextOccurrence(daily('08:00'), 'Asia/Riyadh', after).at.toISOString()).toBe(
      '2026-11-27T05:00:00.000Z',
    );
    expect(nextOccurrence(daily('08:00'), 'Europe/London', after).at.toISOString()).toBe(
      '2026-11-27T08:00:00.000Z',
    );
  });

  it('TC-099 US-030 DST gap: 02:30 on a 02:00 → 03:00 night runs once at 03:00', () => {
    // Europe/Berlin 2027-03-28: clocks jump from 02:00 (CET) to 03:00 (CEST) at 01:00Z.
    expect(
      scheduledInstant({ year: 2027, month: 3, day: 28, hour: 2, minute: 30 }, 'Europe/Berlin').toISOString(),
    ).toBe('2027-03-28T01:00:00.000Z');
    const runs = runsBetween(daily('02:30'), 'Europe/Berlin', '2027-03-26T12:00:00Z', '2027-03-29T12:00:00Z');
    expect(runs).toEqual([
      '2027-03-27T01:30:00.000Z', // 02:30 CET
      '2027-03-28T01:00:00.000Z', // the gap night: 03:00 CEST, once
      '2027-03-29T00:30:00.000Z', // 02:30 CEST
    ]);
  });

  it('TC-100 US-030 DST overlap: 01:30 on a night when it happens twice runs once, at the first 01:30', () => {
    // America/New_York 2027-11-07: 02:00 EDT → 01:00 EST; 01:30 happens at 05:30Z and at 06:30Z.
    const runs = runsBetween(
      daily('01:30'),
      'America/New_York',
      '2027-11-06T12:00:00Z',
      '2027-11-08T12:00:00Z',
    );
    expect(runs).toEqual(['2027-11-07T05:30:00.000Z', '2027-11-08T06:30:00.000Z']);
  });

  it('a run of a given local date (daily report at 21:00 Riyadh)', () => {
    expect(occurrenceOn({ year: 2026, month: 11, day: 26 }, '21:00', 'Asia/Riyadh').toISOString()).toBe(
      '2026-11-26T18:00:00.000Z',
    );
  });
});
