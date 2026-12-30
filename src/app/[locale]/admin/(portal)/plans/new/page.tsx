import { getTranslations, setRequestLocale } from 'next-intl/server';

import { requireStaffPage } from '@/app/_server/staff';
import { planAgentChoices } from '@/app/_server/staff-plan-page';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { PlanForm } from '@/components/admin/plan-form';
import { PageHeader } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { localDayBounds } from '@/lib/time/local';
import { DEFAULT_TIME_ZONE } from '@/lib/time/zones';

/** US-142, US-160 (API-205): platform owner only. */
export default async function NewPlanPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const user = await requireStaffPage(locale);
  const t = await getTranslations('admin.plans');
  if (!user.isPlatformOwner) return <NoStaffPermission title={t('new')} />;
  return (
    <>
      <p className="mb-3 text-sm">
        <Link href="/admin/plans" prefetch={false} className={LINK}>
          {t('back')}
        </Link>
      </p>
      <PageHeader title={t('new')} subtitle={t('publicNote')} />
      <PlanForm
        agents={await planAgentChoices(user.staffId, locale)}
        today={localDayBounds(new Date(), DEFAULT_TIME_ZONE).date}
      />
    </>
  );
}
