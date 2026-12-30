import { describe, expect, it } from 'vitest';

import { asDraft, changeOf, draftFrom, freeTimes, toInstant, toLocal } from './draft';
import type { AppEvent } from './provider';

const zone = 'Asia/Riyadh';
const base: AppEvent = {
  id: 'e',
  title: 'Review',
  start: '2026-11-22T07:00:00.000Z',
  end: '2026-11-22T08:00:00.000Z',
  allDay: false,
  location: 'Room 1',
  description: 'Join: https://meet.example.test/abc',
  guests: [{ email: 'Sara@Example.test', name: 'Sara' }],
  canChange: true,
  free: false,
  seriesId: null,
  version: '1',
};

describe('CR-035 RULE-153 an event as a person writes it', () => {
  it('EC-303 local times become instants, also where the clock changes', () => {
    expect(toInstant('2026-11-22T10:00', zone)?.toISOString()).toBe('2026-11-22T07:00:00.000Z');
    expect(toInstant('2027-07-01T10:00', 'Europe/Berlin')?.toISOString()).toBe('2027-07-01T08:00:00.000Z');
    expect(toInstant('2027-01-01T10:00', 'Europe/Berlin')?.toISOString()).toBe('2027-01-01T09:00:00.000Z');
    expect(toLocal('2026-11-22T22:30:00Z', zone)).toBe('2026-11-23T01:30');
    for (const wrong of ['2026-02-30T10:00', '2026-11-22T25:00', '2026-11-22', 'tomorrow'])
      expect(toInstant(wrong, zone), wrong).toBeNull();
  });

  it('a new event needs a title and a start, and lasts 30 minutes unless told', () => {
    expect(draftFrom({ start: '2026-11-22T10:00' }, zone)).toBe('title');
    expect(draftFrom({ title: 'x' }, zone)).toBe('start');
    expect(draftFrom({ title: 'x', start: '2026-11-22T10:00' }, zone)).toMatchObject({
      end: '2026-11-22T07:30:00.000Z',
      guests: [],
    });
    const bad = { title: 'x', start: '2026-11-22T10:00' };
    expect(draftFrom({ ...bad, end: '2026-11-22T09:00' }, zone)).toBe('end');
    expect(draftFrom({ ...bad, end: '2027-11-22T09:00' }, zone)).toBe('end');
    expect(draftFrom({ ...bad, guests: ['Sara'] }, zone)).toBe('guests');
    expect(
      draftFrom({ ...bad, guests: Array.from({ length: 21 }, (_, i) => `p${i}@example.test`) }, zone),
    ).toBe('guests');
  });

  it('the last day of an all-day event is the day the person names', () => {
    expect(
      draftFrom({ title: 'x', allDay: true, start: '2026-11-22', end: '2026-11-23' }, zone),
    ).toMatchObject({
      start: '2026-11-22',
      end: '2026-11-24',
    });
  });

  it('a moved event keeps its length, and only what differs is sent; never its text', () => {
    const old = asDraft(base);
    const moved = draftFrom({ start: '2026-11-22T12:00' }, zone, old);
    if (typeof moved === 'string') throw new Error(moved);
    expect(changeOf(old, moved)).toEqual({
      start: '2026-11-22T09:00:00.000Z',
      end: '2026-11-22T10:00:00.000Z',
      allDay: false,
    });
    expect(changeOf(old, { ...old, description: 'other' })).toEqual({});
    expect(changeOf(old, { ...old, location: null })).toEqual({ location: null });
  });
});

describe('CR-035 US-149 free times', () => {
  const free = (events: AppEvent[], over = {}) =>
    freeTimes(events, {
      from: '2026-11-22',
      to: '2026-11-22',
      dayStart: '08:00',
      dayEnd: '18:00',
      minutes: 60,
      zone,
      now: new Date('2026-11-21T00:00:00Z'),
      ...over,
    }).map((f) => `${f.from}-${f.to}`);

  it('goes around events that overlap, and leaves out gaps that are too short', () => {
    const second = { ...base, start: '2026-11-22T07:30:00.000Z', end: '2026-11-22T09:00:00.000Z' };
    const third = { ...base, start: '2026-11-22T09:30:00.000Z', end: '2026-11-22T12:00:00.000Z' };
    expect(free([third, base, second])).toEqual(['08:00-10:00', '15:00-18:00']);
  });
  it('an event that does not block time counts as free; a whole day does not', () => {
    expect(free([{ ...base, free: true }])).toEqual(['08:00-18:00']);
    expect(free([{ ...base, allDay: true, start: '2026-11-22', end: '2026-11-23' }])).toEqual([]);
  });
  it('starts now, never in the past', () => {
    expect(free([], { now: new Date('2026-11-22T10:02:00Z') })).toEqual(['13:05-18:00']);
  });
});
