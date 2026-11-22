import { hasLocale } from 'next-intl';

import type { Locale } from './config';
import { messagesFor, type Messages } from './messages';
import { routing } from './routing';

/** RULE-057 default zone, used when nobody is signed in or settings cannot be read. */
export const DEFAULT_TIME_ZONE = 'Asia/Riyadh';

export interface RequestI18nConfig {
  locale: Locale;
  messages: Messages;
  timeZone: string;
}

/**
 * Resolves the locale for a request (unknown → default locale), loads its messages and applies the owner's
 * time zone when one is known (US-052, TD-008).
 */
export async function resolveRequestConfig(
  requestLocale: Promise<string | undefined>,
  ownerTimeZone: () => Promise<string | undefined> = async () => undefined,
): Promise<RequestI18nConfig> {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  let timeZone = DEFAULT_TIME_ZONE;
  try {
    timeZone = (await ownerTimeZone()) ?? DEFAULT_TIME_ZONE;
  } catch {
    timeZone = DEFAULT_TIME_ZONE;
  }
  return { locale, messages: messagesFor(locale), timeZone };
}
