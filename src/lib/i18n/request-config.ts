import { hasLocale } from 'next-intl';

import { messagesFor, type Messages } from './messages';
import { routing } from './routing';
import type { Locale } from './config';

/** Owner default zone until settings are loaded per request (seed default, data-model.md §8). */
export const DEFAULT_TIME_ZONE = 'Asia/Riyadh';

export interface RequestI18nConfig {
  locale: Locale;
  messages: Messages;
  timeZone: string;
}

/** Resolves the locale for a request (unknown → default locale) and loads its messages. */
export async function resolveRequestConfig(
  requestLocale: Promise<string | undefined>,
): Promise<RequestI18nConfig> {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  return { locale, messages: messagesFor(locale), timeZone: DEFAULT_TIME_ZONE };
}
