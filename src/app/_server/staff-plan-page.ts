import type { Locale } from '@/lib/i18n/config';

import { container } from './container';

/** RULE-145: the agents that can be in the list of a plan: published, open to all, and not the Coordinator. */
export async function planAgentChoices(staffId: string, locale: Locale) {
  return (await container().catalogue.list(staffId))
    .filter((a) => a.visibility === 'all' && !a.builtin && a.version !== null)
    .map((a) => ({ id: a.id, name: locale === 'ar' ? a.nameAr : a.nameEn, enabled: a.enabled }));
}
