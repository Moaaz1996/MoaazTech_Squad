/** CR-043 (RULE-189): what My day shows, shared by the server and the page, and the periods of its views. */
type Provider = 'microsoft' | 'google';
export type EntryVia = 'web' | 'voice' | 'chat' | 'telegram' | 'teams' | 'meeting';

/** The calendar an entry was also added to (RULE-190). */
export interface EntryCalendar {
  connectionId: string;
  provider: Provider;
  address: string;
  /** `pending`: not in the calendar yet (EC-381); `ask`: the person must answer or try again. */
  state: 'pending' | 'ok' | 'ask';
}
/** An event that is not as it should be: shown with "Try again", also for an entry that was deleted here. */
export interface CalendarTodo extends EntryCalendar {
  kind: 'task' | 'reminder';
  id: string;
  title: string;
  /** What is still to do in the calendar. */
  action: 'save' | 'remove';
}
/** A calendar that entries can go to. */
export interface DayCalendar {
  id: string;
  provider: Provider;
  address: string;
}

/** One line of My day. Dates are local dates of the person, so that it stands on the same day everywhere. */
export interface DayEntry {
  kind: 'task' | 'reminder' | 'event';
  id: string;
  title: string;
  details: string | null;
  assignee: string | null;
  priority: 'high' | 'medium' | 'low' | null;
  /** Null: a task without a date. */
  at: string | null;
  date: string | null;
  /** The last day of an event of several days; otherwise the same as `date`. */
  endDate: string | null;
  allDay: boolean;
  done: boolean;
  late: boolean;
  /** Only for a reminder. */
  reminder: {
    status: 'scheduled' | 'delivered' | 'done' | 'cancelled';
    /** Its own time; `at` is the later one while it is snoozed. */
    dueAt: string;
    snoozed: boolean;
    advanceNotices: number[];
  } | null;
  /** Where it came from, with the conversation or meeting when that still exists. Null for an event. */
  origin: { via: EntryVia; threadId: string | null; meetingId: string | null } | null;
  calendar: EntryCalendar | null;
  /** Only for an event of a connected calendar. */
  event: {
    connectionId: string;
    eventId: string;
    provider: Provider;
    address: string;
    endAt: string | null;
    canChange: boolean;
  } | null;
}

export interface DayPart {
  items: DayEntry[];
  more: boolean;
}
export interface DayData {
  today: string;
  timeZone: string;
  from: string;
  to: string;
  items: DayEntry[];
  /** More entries than one answer holds. */
  more: boolean;
  /** Only for the list. */
  late: DayPart | null;
  later: DayPart | null;
  undated: DayPart | null;
  /** EC-305: addresses of calendars that could not be read. */
  calendarFailed: string[];
  calendars: DayCalendar[];
  /** The last look into the calendars that hold entries (RULE-190). */
  lookedAt: string | null;
  /** Events that do not match their entry yet. */
  todo: CalendarTodo[];
}

/** DEF-061: the list shows the events of connected calendars of this many days; the month shows the later ones. */
export const EVENT_DAYS = 35;

// Periods ---------------------------------------------------------------------------------------------------------------
export const DAY_VIEWS = ['list', 'day', 'week', 'month'] as const;
export type DayView = (typeof DAY_VIEWS)[number];

const toUtc = (date: string) => new Date(`${date}T00:00:00Z`);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && isoOf(value) === value;
}
function isoOf(value: string): string | null {
  const d = toUtc(value);
  return Number.isNaN(d.getTime()) ? null : isoDay(d);
}
export function addDays(date: string, days: number): string {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDay(d);
}
/** The same day of another month, or its last day. */
export function addMonths(date: string, months: number): string {
  const d = toUtc(date);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months + 1, 0));
  return isoDay(
    new Date(
      Date.UTC(last.getUTCFullYear(), last.getUTCMonth(), Math.min(d.getUTCDate(), last.getUTCDate())),
    ),
  );
}
/** In Europe the week starts on Monday, elsewhere on Sunday (P). */
function weekStart(date: string, timeZone: string): string {
  const first = timeZone.startsWith('Europe/') ? 1 : 0;
  return addDays(date, -((toUtc(date).getUTCDay() - first + 7) % 7));
}
/** The days a view shows, both included. The list shows Today to the seventh day; a month is filled up to whole weeks. */
export function periodOf(view: DayView, date: string, timeZone: string): { from: string; to: string } {
  switch (view) {
    case 'list':
      return { from: date, to: addDays(date, 6) };
    case 'day':
      return { from: date, to: date };
    case 'week': {
      const from = weekStart(date, timeZone);
      return { from, to: addDays(from, 6) };
    }
    case 'month': {
      const from = weekStart(`${date.slice(0, 7)}-01`, timeZone);
      const last = addDays(addMonths(`${date.slice(0, 7)}-01`, 1), -1);
      return { from, to: addDays(weekStart(last, timeZone), 6) };
    }
  }
}
/** The date that the arrows lead to. */
export function step(view: DayView, date: string, by: 1 | -1): string {
  if (view === 'month') return addMonths(date, by);
  return addDays(date, view === 'week' ? 7 * by : by);
}
export function daysOf(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return days;
}
export const onDay = (e: DayEntry, date: string) =>
  e.date !== null && e.date <= date && (e.endDate ?? e.date) >= date;
