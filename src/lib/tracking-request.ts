import type { Frequency } from './time/schedule';

/**
 * "@Legal track SAMA news every Monday" / «@القانوني تابع تعاميم ساما كل يوم أحد الساعة 8 صباحًا» (FR-028, PQ-3,
 * RULE-032). The chat composer reads such a request deterministically and shows a confirmation card with the
 * interpretation; nothing is created until the owner confirms (API-064). No AI call and nothing is stored here.
 */
export interface TrackingRequest {
  /** Mentions written before the verb, without "@". */
  mentions: string[];
  topic: string;
  frequency: Frequency;
  weekdays: number[];
  monthDay: number | null;
  /** `HH:mm` (24-hour). */
  localTime: string;
  /** No time was written: 08:00 is proposed and the card asks the owner to check it. */
  timeGuessed: boolean;
  /** No frequency was written: daily is proposed. */
  frequencyGuessed: boolean;
}

const DEFAULT_TIME = '08:00';

const VERB_EN = String.raw`(?:please\s+)?(?:track|follow|monitor|watch|keep\s+track\s+of)`;
const VERB_AR = String.raw`(?:من\s+فضلك\s+)?(?:تابع|تابعي|راقب|تتبع|تابعوا)`;
const REQUEST = new RegExp(String.raw`^\s*((?:@\S+\s+)*)(?:${VERB_EN}|${VERB_AR})(?![\p{L}])`, 'iu');

const WEEKDAYS_EN: [RegExp, number][] = [
  [/\bsun(?:day)?s?\b/iu, 0],
  [/\bmon(?:day)?s?\b/iu, 1],
  [/\btue(?:s|sday)?s?\b/iu, 2],
  [/\bwed(?:nesday)?s?\b/iu, 3],
  [/\bthu(?:rs?|rsday)?s?\b/iu, 4],
  [/\bfri(?:day)?s?\b/iu, 5],
  [/\bsat(?:urday)?s?\b/iu, 6],
];
const WEEKDAYS_AR: [RegExp, number][] = [
  [/(?:ال)?أحد|(?:ال)?احد/u, 0],
  [/(?:ال)?[إا]ثنين/u, 1],
  [/(?:ال)?ثلاثاء/u, 2],
  [/(?:ال)?[أا]ربعاء/u, 3],
  [/(?:ال)?خميس/u, 4],
  [/(?:ال)?جمعة/u, 5],
  [/(?:ال)?سبت/u, 6],
];

const DAY_NAME = String.raw`(?:sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day)?s?|sunday|monday|tuesday|wednesday|thursday|friday|saturday`;
const DAY_NAME_AR = String.raw`(?:ال)?(?:أحد|احد|[إا]ثنين|ثلاثاء|[أا]ربعاء|خميس|جمعة|سبت)`;

function westernDigits(text: string): string {
  return text
    .replace(/[٠-٩]/gu, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/gu, (d) => String(d.charCodeAt(0) - 0x06f0));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** True when the message asks an agent to track something on a schedule. */
export function isTrackingRequest(text: string): boolean {
  return REQUEST.test(text);
}

interface Cut {
  rest: string;
  match: RegExpExecArray | null;
}

function cut(text: string, pattern: RegExp): Cut {
  const match = pattern.exec(text);
  if (!match) return { rest: text, match: null };
  return { rest: `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`, match };
}

function readTime(text: string): { rest: string; time: string | null } {
  // 24-hour or 12-hour English: "at 7am", "at 7:30 pm", "at 19:00", "7 am".
  const en = cut(text, /(?:\bat\s+)?\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?![\p{L}])/iu);
  if (en.match) {
    let hour = Number(en.match[1]) % 12;
    if ((en.match[3] ?? '').toLowerCase().startsWith('p')) hour += 12;
    const minute = Number(en.match[2] ?? 0);
    if (hour < 24 && minute < 60) return { rest: en.rest, time: `${pad(hour)}:${pad(minute)}` };
  }
  // Arabic: "الساعة 8 صباحًا", "الساعة 7:30 مساءً", "الساعة 19:00".
  const ar = cut(
    text,
    /(?:في\s+)?(?:الساعة|الساعه|ساعة)\s*(\d{1,2})(?::(\d{2}))?\s*(صباح[ًا]*|مساء[ًا]*|ظهر[ًا]*|ليل[ًا]*|ص|م)?(?![\p{L}\p{M}])/u,
  );
  if (ar.match) {
    let hour = Number(ar.match[1]);
    const minute = Number(ar.match[2] ?? 0);
    const part = ar.match[3] ?? '';
    if (/^(?:م|مساء|ليل)/u.test(part) && hour < 12) hour += 12;
    if (/^(?:ص|صباح)/u.test(part) && hour === 12) hour = 0;
    if (/^ظهر/u.test(part) && hour >= 1 && hour <= 5) hour += 12;
    if (hour < 24 && minute < 60) return { rest: ar.rest, time: `${pad(hour)}:${pad(minute)}` };
  }
  const plain = cut(text, /\bat\s+([01]?\d|2[0-3]):([0-5]\d)\b/iu);
  if (plain.match) return { rest: plain.rest, time: `${pad(Number(plain.match[1]))}:${plain.match[2]}` };
  return { rest: text, time: null };
}

function weekdaysIn(fragment: string, table: [RegExp, number][]): number[] {
  return table.filter(([pattern]) => pattern.test(fragment)).map(([, day]) => day);
}

function readFrequency(text: string): {
  rest: string;
  frequency: Frequency | null;
  weekdays: number[];
  monthDay: number | null;
} {
  // Monthly: "every month on the 5th", "monthly on day 5", "on the 5th of every month", «كل شهر يوم 5», «شهريًا يوم 5».
  const monthlyEn = cut(
    text,
    /\b(?:(?:every|each)\s+month|monthly)(?:\s+on)?(?:\s+(?:the|day))?\s+(\d{1,2})(?:st|nd|rd|th)?\b|\bon\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(?:every|each)\s+month\b/iu,
  );
  if (monthlyEn.match) {
    return {
      rest: monthlyEn.rest,
      frequency: 'monthly',
      weekdays: [],
      monthDay: Number(monthlyEn.match[1] ?? monthlyEn.match[2]),
    };
  }
  const monthlyAr = cut(text, /(?:كل\s+شهر|شهري[ًا]*)\s*(?:في\s+)?(?:يوم\s+)?(\d{1,2})/u);
  if (monthlyAr.match) {
    return { rest: monthlyAr.rest, frequency: 'monthly', weekdays: [], monthDay: Number(monthlyAr.match[1]) };
  }
  // Weekly with days: "every Monday and Thursday", "on Sundays", "weekly on Sunday".
  const weeklyEn = cut(
    text,
    new RegExp(
      String.raw`\b(?:(?:every|each)\s+week\s+on|weekly\s+on|every|each|on)\s+((?:${DAY_NAME})(?:\s*(?:,|and|&)\s*(?:${DAY_NAME}))*)\b`,
      'iu',
    ),
  );
  if (weeklyEn.match) {
    const days = weekdaysIn(weeklyEn.match[1] ?? '', WEEKDAYS_EN);
    if (days.length > 0) return { rest: weeklyEn.rest, frequency: 'weekly', weekdays: days, monthDay: null };
  }
  const weeklyAr = cut(
    text,
    new RegExp(
      String.raw`(?:كل|[أا]سبوعي[ًا]*)\s+(?:يوم\s+)?((?:${DAY_NAME_AR})(?:\s*(?:،|,|و)\s*(?:يوم\s+)?(?:${DAY_NAME_AR}))*)`,
      'u',
    ),
  );
  if (weeklyAr.match) {
    const days = weekdaysIn(weeklyAr.match[1] ?? '', WEEKDAYS_AR);
    if (days.length > 0) return { rest: weeklyAr.rest, frequency: 'weekly', weekdays: days, monthDay: null };
  }
  const daily = cut(
    text,
    /\b(?:every\s+day|each\s+day|daily|every\s+morning|every\s+evening)\b|كل\s+يوم|يومي[ًا]*/iu,
  );
  if (daily.match) return { rest: daily.rest, frequency: 'daily', weekdays: [], monthDay: null };
  const weekly = cut(text, /\b(?:every\s+week|weekly)\b|كل\s+[أا]سبوع|[أا]سبوعي[ًا]*/iu);
  if (weekly.match) return { rest: weekly.rest, frequency: 'weekly', weekdays: [], monthDay: null };
  const monthly = cut(text, /\b(?:every\s+month|monthly)\b|كل\s+شهر|شهري[ًا]*/iu);
  if (monthly.match) return { rest: monthly.rest, frequency: 'monthly', weekdays: [], monthDay: null };
  return { rest: text, frequency: null, weekdays: [], monthDay: null };
}

function cleanTopic(text: string): string {
  return text
    .replace(/\s+/gu, ' ')
    .replace(/^[\s,.:;،؛-]+|[\s,.:;،؛?!؟-]+$/gu, '')
    .replace(/^(?:the\s+)?(?:news\s+(?:about|on)\s+)/iu, '')
    .replace(/\s+(?:at|on|and|في|و)$/iu, '')
    .trim();
}

/** Reads a tracking request, or null when the text is not one or has no topic. */
export function parseTrackingRequest(input: string): TrackingRequest | null {
  const text = westernDigits(input).replace(/\s+/gu, ' ').trim();
  const head = REQUEST.exec(text);
  if (!head) return null;
  const mentions = (head[1] ?? '')
    .split(/\s+/u)
    .filter((m) => m.startsWith('@'))
    .map((m) => m.slice(1));
  const body = text.slice(head[0].length);
  const time = readTime(body);
  const freq = readFrequency(time.rest);
  const topic = Array.from(cleanTopic(freq.rest)).slice(0, 300).join('');
  if (!topic) return null;
  return {
    mentions,
    topic,
    frequency: freq.frequency ?? 'daily',
    weekdays: freq.weekdays,
    monthDay: freq.monthDay,
    localTime: time.time ?? DEFAULT_TIME,
    timeGuessed: time.time === null,
    frequencyGuessed: freq.frequency === null,
  };
}
