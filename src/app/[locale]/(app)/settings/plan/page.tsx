import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { PlanLimits, PlanSummary } from '@/components/plan-settings';
import { PageHeader } from '@/components/ui/card';
import { isLocale } from '@/lib/i18n/config';
import { formatDateTime } from '@/lib/time/zones';

/** US-156 (DEV-276; API-146, API-210): the plan of the open account, its limits and what is used. A member has no plan of the own. */
export default async function PlanPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user || !isLocale(locale)) return null; // the layout redirects signed-out visitors
  if (user.role === 'member') redirect(`/${locale}/settings`);
  const t = await getTranslations('yourPlan');
  const c = container();
  const [account, searches, settings] = await Promise.all([
    c.accounts.get(user, locale),
    c.usageStats.searches(),
    c.settings.get(user.accountId),
  ]);
  const { subscription, limits, usage } = account;
  const ends = subscription.endsAt ? new Date(subscription.endsAt) : null;
  const day = 86_400_000;
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <PlanSummary
        name={subscription.planName}
        status={subscription.live ? subscription.status : 'none'}
        price={subscription.price ?? null}
        ends={ends && formatDateTime(ends, locale, settings.timeZone)}
        daysLeft={
          ends && subscription.live ? Math.ceil((ends.getTime() - c.clock.now().getTime()) / day) : null
        }
      />
      <PlanLimits
        items={[
          ...(account.type === 'organization'
            ? [{ key: 'members' as const, used: usage.members, limit: limits.seats }]
            : []),
          { key: 'agents', used: usage.agents, limit: limits.agents },
          { key: 'searches', used: searches.platformUsed, limit: searches.platformLimit },
          { key: 'tasks', used: usage.activeTasks, limit: limits.activeTasks },
          { key: 'storage', used: usage.storageBytes, limit: limits.storageBytes },
        ]}
        extraSearches={searches.addOnSearchesRemaining}
      />
    </>
  );
}
