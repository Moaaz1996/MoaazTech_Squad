import { addLocalDays, isoDate, localParts, scheduledInstant } from './local';

/**
 * Recurring schedules in the owner's wall-clock time (RULE-026, RULE-027; US-028, US-030): daily at a time,
 * weekly on chosen weekdays at a time, monthly on a day 1–28 at a time. Times are kept as local wall-clock
 * times, so a change of time zone keeps "08:00" at 08:00 in the new zone (EC-027), and daylight-saving
 * changes follow {@link scheduledInstant} (EC-028). Pure functions, shared by the server and the screens.
 */
export type Frequency = 'daily' | 'weekly' | 'monthly';

export interface Schedule {
  frequency: Frequency;
  /** `HH:mm`, 24-hour. */
  localTime: string;
  /** 0 = Sunday … 6 = Saturday (weekly only). */
  weekdays: number[];
  /** 1–28 (monthly only). */
  monthDay: number | null;
}

/** RULE-026: monthly tasks run on a day that exists in every month. */
export const MAX_MONTH_DAY = 28;

export type ScheduleProblem = 'WEEKDAYS_REQUIRED' | 'MONTH_DAY_REQUIRED' | 'MONTH_DAY_RANGE' | 'TIME_INVALID';

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/u;

/** Why a schedule cannot be saved, or null when it is valid (TC-094: day 28 accepted, 29 refused). */
export function scheduleProblem(s: Schedule): ScheduleProblem | null {
  if (!TIME.test(s.localTime)) return 'TIME_INVALID';
  if (s.frequency === 'weekly' && s.weekdays.length === 0) return 'WEEKDAYS_REQUIRED';
  if (s.frequency === 'monthly') {
    if (s.monthDay === null) return 'MONTH_DAY_REQUIRED';
    if (!Number.isInteger(s.monthDay) || s.monthDay < 1 || s.monthDay > MAX_MONTH_DAY)
      return 'MONTH_DAY_RANGE';
  }
  return null;
}

export function parseLocalTime(value: string): { hour: number; minute: number } {
  const m = TIME.exec(value);
  if (!m) throw new Error('invalid local time');
  return { hour: Number(m[1]), minute: Number(m[2]) };
}

function weekdayOf(date: { year: number; month: number; day: number }): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

function runsOn(s: Schedule, date: { year: number; month: number; day: number }): boolean {
  if (s.frequency === 'daily') return true;
  if (s.frequency === 'weekly') return s.weekdays.includes(weekdayOf(date));
  return s.monthDay === date.day;
}

export interface Occurrence {
  /** The instant of the run. */
  at: Date;
  /** The owner's local date of the run (RULE-026: at most one run per local date). */
  localDate: string;
}

/**
 * The first run strictly after `after`, in `zone`. One instant per local date: in a daylight-saving overlap
 * the first occurrence, in a gap the first valid minute after it (RULE-027).
 */
export function nextOccurrence(s: Schedule, zone: string, after: Date): Occurrence {
  if (scheduleProblem(s)) throw new Error('invalid schedule');
  const { hour, minute } = parseLocalTime(s.localTime);
  const start = localParts(after, zone);
  // Two months cover every monthly day 1–28 and every weekday.
  for (let i = 0; i <= 62; i++) {
    const date = addLocalDays(start, i);
    if (!runsOn(s, date)) continue;
    const at = scheduledInstant({ ...date, hour, minute }, zone);
    if (at.getTime() > after.getTime()) return { at, localDate: isoDate(date) };
  }
  throw new Error('no occurrence found');
}

/** The run of a local date at `localTime` in `zone` (the daily report, RULE-021). */
export function occurrenceOn(
  localDate: { year: number; month: number; day: number },
  localTime: string,
  zone: string,
): Date {
  const { hour, minute } = parseLocalTime(localTime);
  return scheduledInstant({ ...localDate, hour, minute }, zone);
}
