import type { Locale } from '@/lib/i18n/config';
import type { StaffPlanList } from '@/modules/staff';

import { container } from './container';

/** RULE-145: the agents that can be in the list of a plan: published and open to all. */
export async function planAgentChoices(staffId: string, locale: Locale) {
  return (await container().catalogue.list(staffId))
    .filter((a) => a.visibility === 'all' && a.version !== null)
    .map((a) => ({ id: a.id, name: locale === 'ar' ? a.nameAr : a.nameEn, enabled: a.enabled }));
}

/** RULE-139: the member plans that can be given; `current` is kept in the list also when it is archived. */
export function memberPlanChoices(plans: StaffPlanList['items'], locale: Locale, current?: string) {
  return plans
    .filter((p) => p.accountType === 'member' && (!p.archivedAt || p.id === current))
    .map((p) => ({ id: p.id, name: locale === 'ar' ? p.nameAr : p.nameEn }));
}
