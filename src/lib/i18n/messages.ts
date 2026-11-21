import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';

import type { Locale } from './config';

export type Messages = typeof en;

const catalogs: Record<Locale, Messages> = { ar, en };

export function messagesFor(locale: Locale): Messages {
  return catalogs[locale];
}
