import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

/** Shapes from openapi.yaml used by the Coordinator screens (plain data from the API). */
export interface ReminderView {
  id: string;
  text: string;
  dueAt: string;
  timeZone: string;
  advanceNotices: number[];
  channels: string[];
  status: 'scheduled' | 'delivered' | 'done' | 'cancelled';
  snoozedUntil: string | null;
  createdVia: string;
}

export interface TaskView {
  id: string;
  title: string;
  assignee: string | null;
  dueAt: string | null;
  priority: 'high' | 'medium' | 'low';
  status: 'todo' | 'in_progress' | 'done';
  overdue: boolean;
  sourceMeetingId: string | null;
}

export interface NoteView {
  id: string;
  body: string;
  createdVia: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgendaView {
  date: string;
  timeZone: string;
  items: {
    kind: 'task' | 'reminder' | 'event';
    id: string;
    title: string;
    assignee: string | null;
    at: string | null;
    overdue: boolean;
    allDay?: boolean;
  }[];
  calendarFailed: boolean;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** RULE-057 / US-052: Gregorian dates, Western digits, 24-hour time in the owner's zone. */
export function dateTimeFormat(locale: Locale, timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(intlLocaleOf(locale), {
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23',
    timeZone,
  });
}

export function timeFormat(locale: Locale, timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(intlLocaleOf(locale), { timeStyle: 'short', hourCycle: 'h23', timeZone });
}
