/**
 * Wall-clock time in an IANA zone (US-052, RULE-030, RULE-031, RULE-032): convert between instants and the
 * owner's local date/time with the runtime's time-zone data (Intl), including daylight-saving changes.
 *
 * - A local time that does not exist (clocks jump forward) moves forward by the size of the gap
 *   (02:30 on a spring-forward night becomes 03:30), so a reminder is never silently lost.
 * - A local time that happens twice (clocks go back) resolves to the first occurrence.
 */
export interface LocalDateTime {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
}

export interface LocalParts extends LocalDateTime {
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      weekday: 'short',
    });
    formatters.set(zone, f);
  }
  return f;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** The local calendar date, time and weekday of an instant in `zone`. */
export function localParts(instant: Date, zone: string): LocalParts {
  const parts: Record<string, string> = {};
  for (const p of formatter(zone).formatToParts(instant)) parts[p.type] = p.value;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    weekday: WEEKDAYS[parts.weekday ?? 'Sun'] ?? 0,
  };
}

/** Offset of `zone` from UTC at `instant`, in milliseconds (positive east of Greenwich). */
export function zoneOffsetMs(instant: Date, zone: string): number {
  const p = localParts(instant, zone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, instant.getUTCSeconds());
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

function wallMs(local: LocalDateTime): number {
  return Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
}

/** The first instant at which the clock in `zone` shows exactly `local`, or null inside a DST gap. */
function firstExactInstant(local: LocalDateTime, zone: string): number | null {
  const wall = wallMs(local);
  // Candidate instants for each offset in force around that wall time; keep those that show it.
  const offsets = new Set<number>();
  for (const probe of [wall - 86_400_000, wall, wall + 86_400_000]) {
    offsets.add(zoneOffsetMs(new Date(probe), zone));
  }
  const matches = [...offsets]
    .map((offset) => wall - offset)
    .filter((t) => wallMs(localParts(new Date(t), zone)) === wall)
    .sort((a, b) => a - b);
  return matches[0] ?? null;
}

/** The instant at which the clock in `zone` shows `local` (see the DST rules above). */
export function zonedToUtc(local: LocalDateTime, zone: string): Date {
  const exact = firstExactInstant(local, zone);
  if (exact !== null) return new Date(exact);
  // Gap (spring forward): shift by the gap, i.e. use the offset before the change.
  const wall = wallMs(local);
  const before = zoneOffsetMs(new Date(wall - 86_400_000), zone);
  return new Date(wall - before);
}

const MINUTE_MS = 60_000;

/**
 * RULE-027 / EC-028 for schedules (daily report, tracking tasks): a local time that does not exist runs at the
 * first valid minute after it (02:30 on a 02:00 → 03:00 night runs at 03:00); a local time that happens twice
 * runs once, at its first occurrence.
 */
export function scheduledInstant(local: LocalDateTime, zone: string): Date {
  const exact = firstExactInstant(local, zone);
  if (exact !== null) return new Date(exact);
  const wall = wallMs(local);
  // Inside a gap: the earliest minute whose local wall time is later than `local` is the end of the gap.
  let hi = zonedToUtc(local, zone).getTime();
  let lo = hi - 6 * 60 * MINUTE_MS;
  while (hi - lo > MINUTE_MS) {
    const mid = lo + Math.floor((hi - lo) / 2 / MINUTE_MS) * MINUTE_MS;
    if (wallMs(localParts(new Date(mid), zone)) > wall) hi = mid;
    else lo = mid;
  }
  return new Date(hi);
}

/** The local calendar date `days` after the local date of `instant` (calendar arithmetic, DST-safe). */
export function addLocalDays(
  date: { year: number; month: number; day: number },
  days: number,
): { year: number; month: number; day: number } {
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** `YYYY-MM-DD` of a local date. */
export function isoDate(date: { year: number; month: number; day: number }): string {
  return `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
}

/** Start (inclusive) and end (exclusive) instants of the local day of `instant` in `zone`. */
export function localDayBounds(instant: Date, zone: string): { date: string; start: Date; end: Date } {
  const p = localParts(instant, zone);
  const next = addLocalDays(p, 1);
  return {
    date: isoDate(p),
    start: zonedToUtc({ year: p.year, month: p.month, day: p.day, hour: 0, minute: 0 }, zone),
    end: zonedToUtc({ ...next, hour: 0, minute: 0 }, zone),
  };
}

/** `YYYY-MM-01` of the local month of `instant` in `zone` (TD-019: usage months follow the owner's zone). */
export function localMonthStart(instant: Date, zone: string): string {
  const p = localParts(instant, zone);
  return isoDate({ year: p.year, month: p.month, day: 1 });
}

/**
 * Start (inclusive) and end (exclusive) instants of a local month `YYYY-MM` in `zone`: midnight of the 1st to
 * midnight of the 1st of the next month, local time.
 */
export function localMonthBounds(month: string, zone: string): { start: Date; end: Date } {
  const [year, mon] = month.split('-').map(Number) as [number, number];
  const next = mon === 12 ? { year: year + 1, month: 1 } : { year, month: mon + 1 };
  return {
    start: zonedToUtc({ year, month: mon, day: 1, hour: 0, minute: 0 }, zone),
    end: zonedToUtc({ ...next, day: 1, hour: 0, minute: 0 }, zone),
  };
}

/**
 * CR-012 (FR-105, D-11, API-105): instants of an inclusive range of local dates `YYYY-MM-DD` in `zone`: `start` is
 * midnight at the beginning of `from` and `end` (exclusive) midnight at the beginning of the day after `to`, both
 * local time (DST-safe). A missing side stays open (null).
 */
export function localDateRange(
  from: string | undefined,
  to: string | undefined,
  zone: string,
): { start: Date | null; end: Date | null } {
  const parts = (date: string) => {
    const [year, month, day] = date.split('-').map(Number) as [number, number, number];
    return { year, month, day };
  };
  return {
    start: from ? zonedToUtc({ ...parts(from), hour: 0, minute: 0 }, zone) : null,
    end: to ? zonedToUtc({ ...addLocalDays(parts(to), 1), hour: 0, minute: 0 }, zone) : null,
  };
}
