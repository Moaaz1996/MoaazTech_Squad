import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { publicContactEmail } from '@/app/_server/public-contact';
import { publicPlans } from '@/app/_server/public-plans';
import { currentUser } from '@/app/_server/session';
import { PlanList } from '@/components/plan-list';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/card';
import { isLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

/** DEV-277 (US-156, RULE-167): the paid plans of the price page, inside the settings. A trial is only for a new account. */
export default async function AllPlansPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user || !isLocale(locale)) return null; // the layout redirects signed-out visitors
  if (user.role === 'member') redirect(`/${locale}/settings`);
  const t = await getTranslations('yourPlan');
  const c = container();
  const [account, plans, contactEmail] = await Promise.all([
    c.accounts.get(user, locale),
    publicPlans(c.globalDb),
    publicContactEmail(c.globalDb),
  ]);
  return (
    <>
      <PageHeader
        title={t('allTitle')}
        subtitle={contactEmail ? undefined : t('howLater')}
        action={
          <Link href="/settings/plan" className={buttonClasses('secondary')}>
            {t('back')}
          </Link>
        }
      />
      <PlanList
        plans={plans?.filter((plan) => plan.kind === 'paid') ?? []}
        current={account.subscription.live ? account.subscription.planName : null}
        contactEmail={contactEmail}
      />
    </>
  );
}
