/**
 * Locale facts shared by server and client code (ADR-001, architecture.md §8.4).
 * Kept free of Next.js imports so it can be used anywhere, including tests.
 */
export const LOCALES = ['ar', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

/** Used when the browser asks for neither Arabic nor English. Arabic browsers get Arabic via detection. */
export const DEFAULT_LOCALE: Locale = 'en';

export type Direction = 'rtl' | 'ltr';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** The language of a page address; anything else is the default. */
export function toLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** `<html dir>` per locale (RULE-056). */
export function directionOf(locale: Locale): Direction {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

/**
 * BCP 47 tag for Intl formatting: Western digits and the Gregorian calendar in both languages (RULE-057).
 */
export function intlLocaleOf(locale: Locale): string {
  return locale === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB-u-ca-gregory';
}

/**
 * Picks the best supported locale from an Accept-Language header (used for problem+json titles and
 * notifications, api-documentation.md §1 "Language"). Falls back to DEFAULT_LOCALE.
 */
export function negotiateLocale(acceptLanguage: string | null | undefined): Locale {
  if (!acceptLanguage) return DEFAULT_LOCALE;
  const ranked = acceptLanguage
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';');
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      const quality = q ? Number.parseFloat(q.slice(2)) : 1;
      return {
        base: tag.trim().toLowerCase().split('-')[0] ?? '',
        quality: Number.isNaN(quality) ? 0 : quality,
        index,
      };
    })
    .filter((entry) => entry.quality > 0)
    .sort((x, y) => y.quality - x.quality || x.index - y.index);
  for (const entry of ranked) {
    if (isLocale(entry.base)) return entry.base;
  }
  return DEFAULT_LOCALE;
}
