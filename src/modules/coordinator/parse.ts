import { addLocalDays, isoDate, localParts, zonedToUtc, type LocalDateTime } from '@/lib/time/local';

/**
 * Deterministic reminder-time parser (API-069 "deterministic date parser first", RULE-032) for the common
 * Arabic and English phrasings. Times resolve in the owner's zone. Anything it cannot read returns
 * `null` and the caller asks the light model (RULE-053).
 *
 * Ambiguity (RULE-032, EC-038): no date, no AM/PM on an hour from 1 to 12, a date without a time, or a
 * weekday said on that same weekday. The caller always shows the interpretation before saving.
 */
export interface ParsedTime {
  /** Reminder text without the time phrase. */
  text: string;
  at: Date;
  ambiguous: boolean;
  alternatives: Date[];
  /** True when the phrase was relative ("in 2 hours"): no date or time to confirm. */
  relative: boolean;
}

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;

/** Western digits, no Arabic diacritics or tatweel, single spaces. */
export function normaliseInput(input: string): string {
  return input
    .replace(ARABIC_DIGITS, (d) => String(((d.charCodeAt(0) - 0x0660) % 0x90) % 10))
    .replace(/[ً-ْـ]/g, '')
    .replace(/[٫:]/g, ':')
    .replace(/\s+/g, ' ')
    .trim();
}

interface Removal {
  start: number;
  end: number;
}

const EN_WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const AR_WEEKDAYS: [RegExp, number][] = [
  [/(?:ال)?احد/, 0],
  [/(?:ال)?[اإ]ثنين/, 1],
  [/(?:ال)?ثلاثاء/, 2],
  [/(?:ال)?[أا]ربعاء/, 3],
  [/(?:ال)?خميس/, 4],
  [/(?:ال)?جمعة/, 5],
  [/(?:ال)?سبت/, 6],
];

/** Arabic word boundaries: \b does not work for Arabic letters in JS regular expressions. */
const AB = '(?<![\\p{L}\\p{N}])';
const AE = '(?![\\p{L}\\p{N}])';

function find(text: string, pattern: RegExp): RegExpExecArray | null {
  return pattern.exec(text);
}

type RelativeUnit = 'minute' | 'hour' | 'day' | 'week';

interface Relative {
  amount: number;
  unit: RelativeUnit;
  removal: Removal;
}

const MINUTE_MS = 60_000;
const UNIT_MINUTES: Record<RelativeUnit, number> = { minute: 1, hour: 60, day: 1440, week: 10_080 };

/** Alternation of phrases, longest first, with any run of spaces allowed between words. */
function alternation(words: string[]): string {
  return [...words]
    .sort((x, y) => y.length - x.length)
    .map((w) => w.replace(/\./g, '\\.').replace(/ /g, '\\s+'))
    .join('|');
}

function lookup(table: Record<string, number>, raw: string): number | undefined {
  return table[raw.toLowerCase().replace(/\s+/g, ' ')];
}

function at(m: RegExpExecArray): Removal {
  return { start: m.index, end: m.index + m[0].length };
}

// English -------------------------------------------------------------------------------------------------------
const EN_NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  'twenty-five': 25,
  'twenty five': 25,
  thirty: 30,
  forty: 40,
  'forty-five': 45,
  'forty five': 45,
  fifty: 50,
  sixty: 60,
  ninety: 90,
  'a couple of': 2,
  'half an': 0.5,
  'half a': 0.5,
  'a quarter of an': 0.25,
  'quarter of an': 0.25,
};
const EN_NUM = `\\d{1,4}(?:\\.\\d{1,2})?|${alternation(Object.keys(EN_NUMBERS))}`;
const EN_UNIT = 'minutes|minute|mins|min|m|hours|hour|hrs|hr|h|days|day|weeks|week|wks|wk';

function enUnit(raw: string): RelativeUnit {
  const u = raw.toLowerCase();
  if (u.startsWith('m')) return 'minute';
  if (u.startsWith('h')) return 'hour';
  if (u.startsWith('d')) return 'day';
  return 'week';
}

// Arabic --------------------------------------------------------------------------------------------------------
const AR_NUMBERS: Record<string, number> = {
  واحد: 1,
  واحدة: 1,
  اثنين: 2,
  إثنين: 2,
  اثنتين: 2,
  اتنين: 2,
  ثلاث: 3,
  ثلاثة: 3,
  تلات: 3,
  تلاتة: 3,
  أربع: 4,
  اربع: 4,
  أربعة: 4,
  اربعة: 4,
  خمس: 5,
  خمسة: 5,
  ست: 6,
  ستة: 6,
  سبع: 7,
  سبعة: 7,
  ثمان: 8,
  ثماني: 8,
  ثمانية: 8,
  تمن: 8,
  تمانية: 8,
  تسع: 9,
  تسعة: 9,
  عشر: 10,
  عشرة: 10,
  'خمس عشرة': 15,
  'خمسة عشر': 15,
  'خمس عشر': 15,
  عشرين: 20,
  'خمس وعشرين': 25,
  'خمسة وعشرين': 25,
  ثلاثين: 30,
  تلاتين: 30,
  أربعين: 40,
  اربعين: 40,
  'خمس وأربعين': 45,
  'خمسة وأربعين': 45,
  'خمس واربعين': 45,
  'خمسة واربعين': 45,
  خمسين: 50,
  ستين: 60,
};
const AR_UNITS: [string, RelativeUnit][] = [
  ['دقيقة|دقيقه|دقائق|دقايق', 'minute'],
  ['ساعة|ساعه|ساعات', 'hour'],
  ['يوم|أيام|ايام', 'day'],
  ['أسبوع|اسبوع|أسابيع|اسابيع', 'week'],
];
const AR_UNIT = AR_UNITS.map(([w]) => w).join('|');
/** Phrases that carry their own amount: parts of an hour and duals (longest first). */
const AR_FIXED: [string, number, RelativeUnit][] = [
  ['ساعتين ونص|ساعتين ونصف|ساعتان ونصف', 150, 'minute'],
  ['ساعة إلا ربع|ساعة الا ربع|ساعه إلا ربع|ساعه الا ربع', 45, 'minute'],
  ['ساعة وربع|ساعه وربع', 75, 'minute'],
  ['ساعة ونص|ساعة ونصف|ساعه ونص|ساعه ونصف', 90, 'minute'],
  ['ربع ساعة|ربع ساعه', 15, 'minute'],
  ['نص ساعة|نصف ساعة|نص ساعه|نصف ساعه', 30, 'minute'],
  ['دقيقتين|دقيقتان', 2, 'minute'],
  ['ساعتين|ساعتان', 2, 'hour'],
  ['يومين|يومان', 2, 'day'],
  ['أسبوعين|اسبوعين|أسبوعان', 2, 'week'],
];

function arUnit(raw: string): RelativeUnit {
  return AR_UNITS.find(([w]) => new RegExp(`^(?:${w})$`, 'u').test(raw))?.[1] ?? 'day';
}

/**
 * Delays (DEF-024): "in 2 hours", "3 mins from now", "after 20 minutes", "in five minutes", "in half an hour",
 * "an hour and a half from now", «بعد 10 دقائق», «بعد خمس دقائق», «بعد ربع ساعة», «بعد نص ساعة», «بعد ساعتين»,
 * «بعد ساعة ونص», «بعد يوم», «بعد أسبوع». Digits are already Western (normaliseInput).
 */
function relative(text: string): Relative | null {
  const hourAndHalf =
    /\b(?:in|after)\s+(?:an?|one)\s+hour\s+and\s+a\s+half\b|\b(?:an?|one)\s+hour\s+and\s+a\s+half\s+from\s+now\b/iu.exec(
      text,
    );
  if (hourAndHalf) return { amount: 90, unit: 'minute', removal: at(hourAndHalf) };
  const en =
    new RegExp(`\\b(?:in|after)\\s+(${EN_NUM})\\s*(${EN_UNIT})\\b`, 'iu').exec(text) ??
    new RegExp(`\\b(${EN_NUM})\\s*(${EN_UNIT})\\s+from\\s+now\\b`, 'iu').exec(text);
  if (en) {
    const raw = en[1] ?? '';
    return { amount: lookup(EN_NUMBERS, raw) ?? Number(raw), unit: enUnit(en[2] ?? ''), removal: at(en) };
  }

  for (const [words, amount, unit] of AR_FIXED) {
    const m = new RegExp(`${AB}بعد\\s+(?:${words.replace(/ /g, '\\s+')})${AE}`, 'u').exec(text);
    if (m) return { amount, unit, removal: at(m) };
  }
  const ar = new RegExp(
    `${AB}بعد\\s+(?:(\\d{1,4}|${alternation(Object.keys(AR_NUMBERS))})\\s*)?(${AR_UNIT})${AE}`,
    'u',
  ).exec(text);
  if (ar) {
    const amount = ar[1] ? (lookup(AR_NUMBERS, ar[1]) ?? Number(ar[1])) : 1;
    return { amount, unit: arUnit(ar[2] ?? ''), removal: at(ar) };
  }
  return null;
}

/**
 * When a delay ends. Minutes and hours are elapsed time from now (whole minutes; the seconds of "now" are
 * dropped). Whole days and weeks keep the local wall-clock time in the owner's zone, so "in 2 days" at 12:00
 * stays 12:00 across a daylight-saving change.
 */
function relativeInstant(rel: Relative, now: Date, zone: string): Date {
  const start = Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS;
  const days = rel.unit === 'day' ? rel.amount : rel.unit === 'week' ? rel.amount * 7 : null;
  if (days !== null && Number.isInteger(days)) {
    const p = localParts(new Date(start), zone);
    return zonedToUtc({ ...addLocalDays(p, days), hour: p.hour, minute: p.minute }, zone);
  }
  return new Date(start + Math.round(rel.amount * UNIT_MINUTES[rel.unit]) * MINUTE_MS);
}

interface DatePart {
  offsetDays?: number;
  weekday?: number;
  next?: boolean;
  iso?: { year: number; month: number; day: number };
  evening?: boolean;
  removal: Removal;
}

function datePart(text: string): DatePart | null {
  const iso = /\b(?:on\s+)?(\d{4})-(\d{2})-(\d{2})\b/u.exec(text);
  if (iso) {
    return {
      iso: { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) },
      removal: { start: iso.index, end: iso.index + iso[0].length },
    };
  }
  const words: [RegExp, Omit<DatePart, 'removal'>][] = [
    [/\bday after tomorrow\b/iu, { offsetDays: 2 }],
    [new RegExp(`${AB}بعد\\s+(?:غد|غدا|بكرة|بكره)${AE}`, 'u'), { offsetDays: 2 }],
    [/\btomorrow\b/iu, { offsetDays: 1 }],
    [new RegExp(`${AB}(?:غدا|بكرة|بكره|غد)${AE}`, 'u'), { offsetDays: 1 }],
    [/\byesterday\b/iu, { offsetDays: -1 }],
    [new RegExp(`${AB}(?:امس|أمس|البارحة)${AE}`, 'u'), { offsetDays: -1 }],
    [/\btonight\b/iu, { offsetDays: 0, evening: true }],
    [new RegExp(`${AB}الليلة${AE}`, 'u'), { offsetDays: 0, evening: true }],
    [/\btoday\b/iu, { offsetDays: 0 }],
    [new RegExp(`${AB}اليوم${AE}`, 'u'), { offsetDays: 0 }],
  ];
  for (const [pattern, part] of words) {
    const m = find(text, pattern);
    if (m) return { ...part, removal: { start: m.index, end: m.index + m[0].length } };
  }
  const en = new RegExp(`\\b(?:on\\s+)?(next\\s+|this\\s+)?(${EN_WEEKDAYS.join('|')})\\b`, 'iu').exec(text);
  if (en) {
    return {
      weekday: EN_WEEKDAYS.indexOf((en[2] ?? '').toLowerCase()),
      next: Boolean(en[1]?.toLowerCase().startsWith('next')),
      removal: { start: en.index, end: en.index + en[0].length },
    };
  }
  for (const [day, index] of AR_WEEKDAYS) {
    const m = new RegExp(
      `${AB}(?:يوم\\s+)?${day.source}(\\s+(?:القادم|القادمة|الجاي|الجاية|المقبل|المقبلة))?${AE}`,
      'u',
    ).exec(text);
    if (m) {
      return { weekday: index, next: Boolean(m[1]), removal: { start: m.index, end: m.index + m[0].length } };
    }
  }
  return null;
}

interface TimePart {
  hour: number;
  minute: number;
  /** null: no AM/PM and the hour could be either. */
  meridiem: 'am' | 'pm' | null;
  removal: Removal;
}

const AR_AM = '(?:صباحا|صباحًا|صباح|ص|الصبح|الصباح|فجرا|الفجر)';
const AR_PM = '(?:مساء|مساءا|م|المساء|مساءً|العصر|عصرا|الظهر|ظهرا|بالليل|ليلا|الليل)';

function timePart(text: string): TimePart | null {
  const en =
    /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?![\p{L}])|\bat\s+(\d{1,2})(?::(\d{2}))?\b|\b(\d{1,2}):(\d{2})\b|\b(?:at\s+)?(noon|midnight)\b/iu.exec(
      text,
    );
  const ar = new RegExp(
    `${AB}(?:الساعة|الساعه|ساعة|عند)\\s*(\\d{1,2})(?::(\\d{2}))?(?:\\s*(?:و\\s*)?(نص|نصف|ربع))?(?:\\s*(${AR_AM}|${AR_PM}))?${AE}`,
    'u',
  ).exec(text);
  const m = en && (!ar || en.index <= ar.index) ? en : null;
  if (m) {
    const removal = { start: m.index, end: m.index + m[0].length };
    if (m[8]) {
      const noon = m[8].toLowerCase() === 'noon';
      return { hour: noon ? 12 : 0, minute: 0, meridiem: noon ? 'pm' : 'am', removal };
    }
    if (m[3]) {
      return {
        hour: Number(m[1]),
        minute: Number(m[2] ?? 0),
        meridiem: m[3].toLowerCase().startsWith('a') ? 'am' : 'pm',
        removal,
      };
    }
    const hourText = m[4] ?? m[6] ?? '0';
    const hour = Number(hourText);
    const minute = Number(m[5] ?? m[7] ?? 0);
    // "17:00", "09:30": a 24-hour clock is not ambiguous.
    const twentyFour = hour === 0 || hour > 12 || (hourText.length === 2 && (m[5] ?? m[7]) !== undefined);
    return { hour, minute, meridiem: twentyFour ? (hour >= 12 ? 'pm' : 'am') : null, removal };
  }
  if (ar) {
    const hour = Number(ar[1]);
    const fraction = ar[3] === 'ربع' ? 15 : ar[3] ? 30 : 0;
    const minute = ar[2] ? Number(ar[2]) : fraction;
    const word = ar[4] ?? '';
    const meridiem = word
      ? new RegExp(`^${AR_AM}$`, 'u').test(word)
        ? 'am'
        : 'pm'
      : hour === 0 || hour > 12
        ? hour >= 12
          ? 'pm'
          : 'am'
        : null;
    return { hour, minute, meridiem, removal: { start: ar.index, end: ar.index + ar[0].length } };
  }
  return null;
}

function to24(hour: number, meridiem: 'am' | 'pm'): number {
  const h = hour % 12;
  return meridiem === 'pm' ? h + 12 : h;
}

/** Drops "remind me (to)", mentions and the removed phrases; keeps the duty itself. */
function cleanText(text: string, removals: Removal[]): string {
  let out = text;
  for (const r of [...removals].sort((a, b) => b.start - a.start)) {
    out = `${out.slice(0, r.start)} ${out.slice(r.end)}`;
  }
  return out
    .replace(/(^|\s)@\S+/gu, ' ')
    .replace(/^\s*(?:please\s+)?(?:remind me|reminder|set a reminder)\s*(?:to|about|that|:)?\s*/iu, '')
    .replace(
      new RegExp(`^\\s*(?:من فضلك\\s+)?(?:ذكرني|ذكرنى|فكرني|تذكير)\\s*(?::|بأن|بان|أن|ان|ب)?\\s*`, 'u'),
      '',
    )
    .replace(/\s+(?:at|on|to)\s*$/iu, '')
    .replace(/^\s*(?:to|at|on)\s+/iu, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.:;،-]+|[\s,.:;،-]+$/gu, '')
    .trim();
}

/** Interprets the time in `input`; null when no date, time or relative phrase is recognised. */
export function parseReminderText(input: string, now: Date, zone: string): ParsedTime | null {
  const text = normaliseInput(input);
  const rel = relative(text);
  if (rel) {
    return {
      text: cleanText(text, [rel.removal]) || text,
      at: relativeInstant(rel, now, zone),
      ambiguous: false,
      alternatives: [],
      relative: true,
    };
  }
  const date = datePart(text);
  const time = timePart(text);
  if (!date && !time) return null;
  const today = localParts(now, zone);
  const removals = [date?.removal, time?.removal].filter((r): r is Removal => Boolean(r));
  const reminder = cleanText(text, removals) || text;
  let ambiguous = !date || !time;

  // Candidate local dates.
  let days: { year: number; month: number; day: number }[];
  if (date?.iso) days = [date.iso];
  else if (date?.offsetDays !== undefined) days = [addLocalDays(today, date.offsetDays)];
  else if (date?.weekday !== undefined) {
    let ahead = (date.weekday - today.weekday + 7) % 7;
    // "next Monday" is the coming Monday (stated in the interpretation for the owner to confirm).
    if (ahead === 0) {
      ambiguous = true; // EC-038: "next Friday" said on a Friday
      ahead = 7;
    }
    days = [addLocalDays(today, ahead)];
    if ((date.weekday - today.weekday + 7) % 7 === 0) days.push(today, addLocalDays(today, 14));
  } else days = [today, addLocalDays(today, 1)];

  // Candidate hours.
  let hours: number[];
  let minute = 0;
  if (time) {
    minute = Math.min(time.minute, 59);
    if (time.meridiem) hours = [to24(time.hour, time.meridiem)];
    else if (date?.evening) hours = [to24(time.hour, 'pm')];
    else {
      ambiguous = true;
      // Hours 1–6 are usually afternoon, 7–11 morning, 12 noon.
      const pmFirst = time.hour <= 6 || time.hour === 12;
      hours = pmFirst
        ? [to24(time.hour, 'pm'), to24(time.hour, 'am')]
        : [to24(time.hour, 'am'), to24(time.hour, 'pm')];
    }
  } else hours = [date?.evening ? 20 : 9];

  const toInstant = (d: { year: number; month: number; day: number }, h: number) =>
    zonedToUtc({ ...d, hour: h, minute } as LocalDateTime, zone);
  const candidates: Date[] = [];
  const primaryDays = date && date.weekday === undefined ? days : days.slice(0, 1);
  if (!date) {
    // Time only: the next time the clock shows it (today, else tomorrow), in the preferred order.
    const ordered = days.flatMap((d) => hours.map((h) => toInstant(d, h)));
    const future = ordered.filter((t) => t > now).sort((a, b) => a.getTime() - b.getTime());
    candidates.push(...future);
  } else {
    for (const d of primaryDays) for (const h of hours) candidates.push(toInstant(d, h));
    for (const d of days.slice(primaryDays.length)) for (const h of hours) candidates.push(toInstant(d, h));
  }
  const unique = candidates.filter((c, i) => candidates.findIndex((x) => x.getTime() === c.getTime()) === i);
  const at = unique[0] ?? toInstant(days[0] ?? today, hours[0] ?? 9);
  const alternatives = unique.slice(1, 3).filter((t) => t > now);
  return { text: reminder, at, ambiguous, alternatives, relative: false };
}

/** "Today 17:00 (Asia/Riyadh)" in the owner's language: today / tomorrow, or the weekday and date. */
export function describeInstant(at: Date, now: Date, zone: string, locale: 'ar' | 'en'): string {
  const p = localParts(at, zone);
  const today = localParts(now, zone);
  const time = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
  let day: string;
  if (isoDate(p) === isoDate(today)) day = locale === 'ar' ? 'اليوم' : 'Today';
  else if (isoDate(p) === isoDate(addLocalDays(today, 1))) day = locale === 'ar' ? 'غدًا' : 'Tomorrow';
  else {
    day = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: zone,
    }).format(at);
  }
  return `${day} ${time} (${zone})`;
}
