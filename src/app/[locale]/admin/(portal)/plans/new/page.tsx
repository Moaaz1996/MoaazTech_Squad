import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { requireStaffPage } from '@/app/_server/staff';
import { memberPlanChoices, planAgentChoices } from '@/app/_server/staff-plan-page';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { PlanForm } from '@/components/admin/plan-form';
import { PageHeader } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

/** US-142 (API-205): platform owner only. */
export default async function NewPlanPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const user = await requireStaffPage(locale);
  const t = await getTranslations('admin.plans');
  if (!user.isPlatformOwner) return <NoStaffPermission title={t('new')} />;
  const { items } = await container().staff.plans(false);
  return (
    <>
      <p className="mb-3 text-sm">
        <Link href="/admin/plans" prefetch={false} className={LINK}>
          {t('back')}
        </Link>
      </p>
      <PageHeader title={t('new')} />
      <PlanForm
        agents={await planAgentChoices(user.staffId, locale)}
        memberPlans={memberPlanChoices(items, locale)}
      />
    </>
  );
}
