import { useLocale, useTranslations } from 'next-intl';

import { yearSaving, type BillingPeriod } from '@/lib/price';
import type { PublicPlan } from '@/lib/public-plan';

export const PERIODS = ['month', 'year'] as const satisfies readonly BillingPeriod[];

/** True when some plans have a price for a month and some for a year, so that the reader can choose. */
export const bothPeriods = (plans: readonly PublicPlan[]) =>
  PERIODS.every((p) => plans.some((plan) => plan.prices.some((x) => x.period === p)));

/** RULE-167: what a plan gives and costs, in words; the price page and the settings say the same. */
export function usePlanOffer(plan: PublicPlan, wanted: BillingPeriod) {
  const t = useTranslations('prices');
  const arabic = useLocale() === 'ar';
  const team = plan.accountType === 'organization';
  // EC-339: a plan with only one price shows that one, whatever is chosen above.
  const price = plan.prices.find((p) => p.period === wanted) ?? plan.prices[0];
  const month = plan.prices.find((p) => p.period === 'month');
  const names = plan.agents.map((a) => (arabic ? a.ar : a.en));
  const gigabytes = plan.storageBytes / 1024 ** 3;
  return {
    name: arabic ? plan.nameAr : plan.nameEn,
    audience: t(team ? 'forTeam' : 'forOne'),
    price,
    saving:
      price?.period === 'year' && month ? yearSaving(month.priceMinor, price.priceMinor)?.percent : null,
    names,
    facts: [
      team ? t('people', { count: plan.seatLimit }) : t('onePerson'),
      plan.agentLimit >= names.length && names.length > 0
        ? t('allAgents', { count: names.length })
        : t('agents', { count: plan.agentLimit }),
      t('searches', { count: plan.searchLimit }),
      t('tasks', { count: plan.taskLimit }),
      ...(plan.storageBytes > 0
        ? [
            gigabytes >= 1
              ? t('storageGb', { size: Math.round(gigabytes * 10) / 10 })
              : t('storageMb', { size: Math.round(plan.storageBytes / 1024 ** 2) }),
          ]
        : []),
    ],
  };
}
