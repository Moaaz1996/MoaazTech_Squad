import { describe, expect, it } from 'vitest';

import { messagesFor } from './messages';
import { DEFAULT_TIME_ZONE, resolveRequestConfig } from './request-config';
import { routing } from './routing';

describe('i18n request configuration', () => {
  it('US-050 routing serves every page under /ar or /en', () => {
    expect(routing.locales).toEqual(['ar', 'en']);
    expect(routing.defaultLocale).toBe('en');
    expect(routing.localePrefix).toBe('always');
  });

  it('US-050 loads the Arabic catalog for /ar', async () => {
    const config = await resolveRequestConfig(Promise.resolve('ar'));
    expect(config).toEqual({ locale: 'ar', messages: messagesFor('ar'), timeZone: DEFAULT_TIME_ZONE });
  });

  it('falls back to the default locale for unknown or missing locales', async () => {
    expect((await resolveRequestConfig(Promise.resolve('fr'))).locale).toBe('en');
    expect((await resolveRequestConfig(Promise.resolve(undefined))).locale).toBe('en');
  });
});
