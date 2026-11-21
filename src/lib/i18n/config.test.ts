import { describe, expect, it } from 'vitest';

import { DEFAULT_LOCALE, directionOf, intlLocaleOf, isLocale, LOCALES, negotiateLocale } from './config';

describe('locale config', () => {
  it('US-050 supports Arabic and English', () => {
    expect(LOCALES).toEqual(['ar', 'en']);
    expect(isLocale('ar')).toBe(true);
    expect(isLocale('fr')).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  it('US-050 RULE-056 Arabic is right-to-left, English left-to-right', () => {
    expect(directionOf('ar')).toBe('rtl');
    expect(directionOf('en')).toBe('ltr');
  });

  it('US-052 RULE-057 uses Western digits and the Gregorian calendar in both languages', () => {
    const date = new Date('2026-11-21T12:00:00Z');
    const ar = new Intl.DateTimeFormat(intlLocaleOf('ar'), { dateStyle: 'short', timeZone: 'UTC' }).format(
      date,
    );
    expect(ar).toMatch(/2026/);
    expect(ar).not.toMatch(/[٠-٩]/);
    expect(new Intl.NumberFormat(intlLocaleOf('ar')).format(1234567)).not.toMatch(/[٠-٩]/);
    expect(
      new Intl.DateTimeFormat(intlLocaleOf('en'), { year: 'numeric', timeZone: 'UTC' }).format(date),
    ).toBe('2026');
  });
});

describe('negotiateLocale', () => {
  it.each([
    [null, DEFAULT_LOCALE],
    ['', DEFAULT_LOCALE],
    ['ar-SA,ar;q=0.9,en;q=0.8', 'ar'],
    ['en-US,en;q=0.9', 'en'],
    ['fr-FR,ar;q=0.5', 'ar'],
    ['fr-FR,de;q=0.5', DEFAULT_LOCALE],
    ['en;q=0.5,ar;q=0.9', 'ar'],
    ['ar;q=0,en', 'en'],
    ['ar;q=abc,en;q=0.1', 'en'],
    ['*', DEFAULT_LOCALE],
  ])('%s → %s', (header, expected) => {
    expect(negotiateLocale(header)).toBe(expected);
  });
});
