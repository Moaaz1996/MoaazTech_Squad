import { z } from 'zod';

import { addLocalDays, isoDate, localParts, zonedToUtc } from '@/lib/time/local';

import type { AppEvent, EventChange, EventDraft } from './provider';

/** RULE-153 (P): people invited by one card. */
export const MAX_GUESTS = 20;
export const MAX_TITLE = 200;
export const MAX_LOCATION = 300;
export const MAX_DESCRIPTION = 4_000;
const MAX_DAYS = 31;
const DAY_MS = 86_400_000;

const emailSchema = z.email().max(254);
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/u;

/** What the agent or the person writes: local times of the person, `YYYY-MM-DDTHH:mm`, or dates for an all-day event. */
export interface EventInput {
  title?: string;
  start?: string;
  end?: string;
  allDay?: boolean;
  location?: string | null;
  description?: string | null;
  guests?: string[];
}
export type DraftProblem = 'title' | 'start' | 'end' | 'guests' | 'location' | 'description';

function date(value: string | undefined): { year: number; month: number; day: number } | null {
  const m = LOCAL.exec(value ?? '');
  if (!m) return null;
  const parts = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  return isoDate(addLocalDays(parts, 0)) === `${m[1]}-${m[2]}-${m[3]}` ? parts : null;
}

/** A local time of the person as an instant (RULE-151, EC-303). */
export function toInstant(value: string | undefined, zone: string): Date | null {
  const day = date(value);
  const m = LOCAL.exec(value ?? '');
  if (!day || m?.[4] === undefined || Number(m[4]) > 23 || Number(m[5]) > 59) return null;
  return zonedToUtc({ ...day, hour: Number(m[4]), minute: Number(m[5]) }, zone);
}

export function toLocal(instant: string, zone: string): string {
  const p = localParts(new Date(instant), zone);
  return `${isoDate(p)}T${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/** The whole event after the change, or the field that is wrong. The end is the last day itself for an all-day event. */
export function draftFrom(input: EventInput, zone: string, before?: EventDraft): EventDraft | DraftProblem {
  const title = (input.title ?? before?.title ?? '').replace(/\s+/gu, ' ').trim();
  if (!title || title.length > MAX_TITLE) return 'title';
  const allDay = input.allDay ?? before?.allDay ?? false;
  let start = before?.start ?? '';
  let end = before?.end ?? '';
  if (allDay) {
    if (input.start !== undefined || !before?.allDay) {
      const first = date(input.start);
      if (!first) return 'start';
      start = isoDate(first);
      if (input.end === undefined) end = isoDate(addLocalDays(first, before?.allDay ? days(before) : 1));
    }
    if (input.end !== undefined) {
      const last = date(input.end);
      if (!last) return 'end';
      end = isoDate(addLocalDays(last, 1));
    }
  } else {
    const length = before && !before.allDay ? Date.parse(before.end) - Date.parse(before.start) : 1_800_000;
    if (input.start !== undefined || !before || before.allDay) {
      const at = toInstant(input.start, zone);
      if (!at) return 'start';
      start = at.toISOString();
      if (input.end === undefined) end = new Date(at.getTime() + length).toISOString();
    }
    if (input.end !== undefined) {
      const at = toInstant(input.end, zone);
      if (!at) return 'end';
      end = at.toISOString();
    }
  }
  const span = Date.parse(end) - Date.parse(start);
  if (!(span > 0) || span > MAX_DAYS * DAY_MS) return 'end';
  const guests = [...new Set((input.guests ?? before?.guests ?? []).map((g) => g.trim().toLowerCase()))];
  // Guests that were there before are the provider's; new ones must be complete addresses.
  if (guests.length > Math.max(MAX_GUESTS, before?.guests.length ?? 0)) return 'guests';
  if (guests.some((g) => !before?.guests.includes(g) && !emailSchema.safeParse(g).success)) return 'guests';
  const location = (input.location === undefined ? before?.location : input.location)?.trim() || null;
  if (location && location.length > MAX_LOCATION) return 'location';
  const description =
    (input.description === undefined ? before?.description : input.description)?.trim() || null;
  if (description && description.length > MAX_DESCRIPTION) return 'description';
  return { title, start, end, allDay, location, description, guests };
}

const days = (event: { start: string; end: string }) =>
  Math.max(1, Math.round((Date.parse(event.end) - Date.parse(event.start)) / DAY_MS));

export const asDraft = (event: AppEvent): EventDraft => ({
  title: event.title,
  start: event.start,
  end: event.end,
  allDay: event.allDay,
  location: event.location,
  description: event.description,
  guests: event.guests.map((g) => g.email.toLowerCase()),
});

/**
 * Only what differs goes to the provider. The text of an existing event is never sent: it can hold the link of an online
 * meeting, and the providers give it to us shortened.
 */
export function changeOf(before: EventDraft, after: EventDraft): EventChange {
  const moved = before.allDay !== after.allDay || before.start !== after.start || before.end !== after.end;
  return {
    ...(before.title === after.title ? {} : { title: after.title }),
    ...(moved ? { start: after.start, end: after.end, allDay: after.allDay } : {}),
    ...(before.location === after.location ? {} : { location: after.location }),
    ...(before.guests.join() === after.guests.join() ? {} : { guests: after.guests }),
  };
}

/** Free times inside the working hours of each day (US-149). `events` hold local wall clock times of the person's zone. */
export function freeTimes(
  events: AppEvent[],
  args: {
    from: string;
    to: string;
    dayStart: string;
    dayEnd: string;
    minutes: number;
    zone: string;
    now: Date;
  },
): { day: string; from: string; to: string }[] {
  const out: { day: string; from: string; to: string }[] = [];
  const first = date(args.from);
  const last = date(args.to);
  if (!first || !last) return out;
  for (let i = 0; i < MAX_DAYS; i++) {
    const day = isoDate(addLocalDays(first, i));
    if (day > isoDate(last)) break;
    const open = toInstant(`${day}T${args.dayStart}`, args.zone)?.getTime() ?? 0;
    const close = toInstant(`${day}T${args.dayEnd}`, args.zone)?.getTime() ?? 0;
    let at = Math.max(open, Math.ceil(args.now.getTime() / 300_000) * 300_000);
    const busy = events
      .filter((e) => !e.free)
      .map((e) =>
        e.allDay
          ? e.start <= day && day < e.end
            ? [open, close]
            : [0, 0]
          : [Date.parse(e.start), Date.parse(e.end)],
      )
      .sort((a, b) => (a[0] as number) - (b[0] as number)) as [number, number][];
    const add = (until: number) => {
      if (until - at >= args.minutes * 60_000)
        out.push({
          day,
          from: toLocal(new Date(at).toISOString(), args.zone).slice(11),
          to: toLocal(new Date(until).toISOString(), args.zone).slice(11),
        });
    };
    for (const [from, to] of busy) {
      if (to <= at || from >= close) continue;
      add(from);
      at = Math.max(at, to);
    }
    if (at < close) add(close);
  }
  return out;
}
