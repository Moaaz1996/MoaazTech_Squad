import type { Db } from '@/lib/db/types';
import type { DayData, DayEntry, DayPart, EntryCalendar } from '@/lib/my-day';
import type { Clock } from '@/lib/time/clock';
import { addLocalDays, isoDate, localParts, zonedToUtc, type LocalDateTime } from '@/lib/time/local';
import type { AppService } from '@/modules/apps';

import type { CalendarSync } from './calendar';
import * as repo from './repo';

/** Local dates, both included. */
export interface DayQuery {
  from: string;
  to: string;
  /** Entries that are done too. */
  done: boolean;
  /** Also the parts Late, Later and Without a date. */
  list: boolean;
  /** DEF-061: the last day whose events of connected calendars stand under Later; without it only those of the period are read. */
  eventsTo?: string;
  /** "Show all": those parts without the usual limit. */
  all: boolean;
}

const IN_PERIOD = 500;
const IN_PART = 100;

interface DayDeps {
  db: Db;
  clock: Clock;
  calendar: Pick<AppService, 'period' | 'calendars'>;
  sync: CalendarSync;
}

function midnight(date: string, zone: string, plusDays = 0): Date {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const local: LocalDateTime = { year, month, day, hour: 0, minute: 0 };
  return zonedToUtc({ ...addLocalDays(local, plusDays), hour: 0, minute: 0 }, zone);
}

/** RULE-189: everything of the person in a period, from one place, by time. */
export async function dayPeriod(deps: DayDeps, accountId: string, query: DayQuery): Promise<DayData> {
  const { db, clock, sync } = deps;
  const now = clock.now();
  const { zone } = await repo.ownerZone(db, accountId);
  const start = midnight(query.from, zone);
  const end = midnight(query.to, zone, 1);
  const { done, list } = query;
  const inPart = query.all ? IN_PERIOD : IN_PART;
  const localDate = (at: Date) => isoDate(localParts(at, zone));

  const read = async (which: repo.DayPart, limit: number): Promise<DayPart> => {
    const [tasks, reminders] = await Promise.all([
      repo.dayTasks(db, accountId, which, done, limit + 1),
      which.part === 'undated' ? [] : repo.dayReminders(db, accountId, which, done, limit + 1),
    ]);
    const items = [...tasks.map(task), ...reminders.map(reminder)];
    if (which.part !== 'undated') items.sort(byTime);
    return { items: items.slice(0, limit), more: items.length > limit };
  };

  const calendarOf = new Map<string, EntryCalendar>();
  const task = (t: repo.TaskRow & repo.Origin): DayEntry => {
    const at = t.due_at ? new Date(t.due_at) : null;
    const date = at && localDate(at);
    return {
      kind: 'task',
      id: t.id,
      title: t.title,
      details: t.details,
      assignee: t.assignee,
      priority: t.priority,
      at: at?.toISOString() ?? null,
      date,
      endDate: date,
      allDay: false,
      done: t.status === 'done',
      late: at !== null && at < now && t.status !== 'done',
      reminder: null,
      origin: { via: t.created_via, threadId: t.thread_id, meetingId: t.meeting_id },
      calendar: null,
      event: null,
    };
  };
  const reminder = (r: repo.ReminderRow & repo.Origin): DayEntry => {
    const at = new Date(r.snoozed_until ?? r.due_at);
    const date = localDate(at);
    return {
      kind: 'reminder',
      id: r.id,
      title: r.text,
      details: null,
      assignee: null,
      priority: null,
      at: at.toISOString(),
      date,
      endDate: date,
      allDay: false,
      done: r.status === 'done',
      late: at < now && r.status !== 'done',
      reminder: {
        status: r.status,
        dueAt: new Date(r.due_at).toISOString(),
        snoozed: r.snoozed_until !== null,
        advanceNotices: [...r.advance_notices].sort((a, b) => a - b),
      },
      origin: { via: r.created_via, threadId: r.thread_id, meetingId: r.meeting_id },
      calendar: null,
      event: null,
    };
  };

  const none = Promise.resolve(null);
  const [inside, late, later, undated, events, calendars, overview, lookedAt] = await Promise.all([
    read({ part: 'between', start, end }, IN_PERIOD),
    list ? read({ part: 'late', now }, inPart) : none,
    list ? read({ part: 'after', start: end }, inPart) : none,
    list ? read({ part: 'undated' }, inPart) : none,
    deps.calendar.period(accountId, start, query.eventsTo ? midnight(query.eventsTo, zone, 1) : end),
    deps.calendar.calendars(accountId),
    sync.overview(accountId),
    sync.lastLook(accountId),
  ]);
  for (const [key, value] of overview.of) calendarOf.set(key, value);
  const linked = (entry: DayEntry): DayEntry => ({
    ...entry,
    calendar: calendarOf.get(`${entry.kind}:${entry.id}`) ?? null,
  });
  const part = (p: DayPart | null) => p && { ...p, items: p.items.map(linked) };

  const shown: DayEntry[] = (events?.events ?? []).map(({ event, connection }) => {
    // The last day of an all-day event is not included; an event that ends at midnight belongs to the day before.
    const first = event.allDay ? event.start.slice(0, 10) : localDate(new Date(event.start));
    const last = event.allDay
      ? new Date(Date.parse(event.end.slice(0, 10)) - 86_400_000).toISOString().slice(0, 10)
      : localDate(new Date(Date.parse(event.end) - 1));
    return {
      kind: 'event',
      id: `${connection.id}:${event.id}`,
      title: event.title,
      details: null,
      assignee: null,
      priority: null,
      at: (event.allDay ? midnight(first, zone) : new Date(event.start)).toISOString(),
      date: first,
      endDate: last < first ? first : last,
      allDay: event.allDay,
      done: false,
      late: false,
      reminder: null,
      origin: null,
      calendar: null,
      event: {
        connectionId: connection.id,
        eventId: event.id,
        provider: connection.provider,
        address: connection.address,
        endAt: event.allDay ? null : new Date(event.end).toISOString(),
        canChange: event.canChange,
      },
    };
  });
  const inPeriod = shown.filter((e) => (e.date ?? '') <= query.to);
  const ahead = shown.filter((e) => (e.date ?? '') > query.to);
  const after = later && [...later.items, ...ahead].sort(byTime);
  return {
    today: localDate(now),
    timeZone: zone,
    from: query.from,
    to: query.to,
    // In the list a late entry of today stands under Late only.
    items: [...inside.items.filter((e) => !list || !e.late).map(linked), ...inPeriod].sort(byTime),
    more: inside.more || (events?.cut.length ?? 0) > 0,
    late: part(late),
    later: part(after && { items: after.slice(0, inPart), more: later.more || after.length > inPart }),
    undated: part(undated),
    calendarFailed: events?.failed ?? [],
    calendars,
    lookedAt,
    todo: overview.todo,
  };
}

function byTime(a: DayEntry, b: DayEntry): number {
  return (
    (a.date ?? '').localeCompare(b.date ?? '') ||
    Number(b.allDay) - Number(a.allDay) ||
    (a.at ?? '').localeCompare(b.at ?? '') ||
    a.id.localeCompare(b.id)
  );
}
