import { intlLocaleOf, type Locale } from '../i18n/config';

/** RULE-057 default zone. */
export const DEFAULT_TIME_ZONE = 'Asia/Riyadh';

/** True when `zone` is an IANA time zone the runtime knows (API-010 `timeZone`). */
export function isValidTimeZone(zone: string): boolean {
  if (!zone || zone.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** All IANA zones the runtime supports, for pickers. */
export function supportedTimeZones(): string[] {
  return Intl.supportedValuesOf('timeZone');
}

/**
 * US-052 / RULE-057: formats an instant in the owner's zone with Gregorian dates and Western digits in
 * both languages.
 */
export function formatDateTime(instant: Date, locale: Locale, timeZone: string): string {
  return new Intl.DateTimeFormat(intlLocaleOf(locale), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(instant);
}
