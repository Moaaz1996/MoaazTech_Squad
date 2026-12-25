import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { requireStaffPage } from '@/app/_server/staff';
import { memberPlanChoices, planAgentChoices } from '@/app/_server/staff-plan-page';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { PlanForm } from '@/components/admin/plan-form';
import { PageHeader } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { LINK } from '@/components/ui/field';
import { toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

/** US-142 (API-206): platform owner only. */
export default async function PlanPage({ params }: { params: Promise<{ locale: string; planId: string }> }) {
  const { locale: raw, planId } = await params;
  const locale = toLocale(raw);
  setRequestLocale(locale);
  const user = await requireStaffPage(locale);
  const t = await getTranslations('admin.plans');
  if (!user.isPlatformOwner) return <NoStaffPermission title={t('title')} />;
  const { items } = await container().staff.plans(true);
  const plan = items.find((p) => p.id === planId);
  if (!plan) notFound();
  return (
    <>
      <p className="mb-3 text-sm">
        <Link href="/admin/plans" prefetch={false} className={LINK}>
          {t('back')}
        </Link>
      </p>
      <PageHeader
        title={<bdi>{locale === 'ar' ? plan.nameAr : plan.nameEn}</bdi>}
        subtitle={t(plan.accountType === 'member' ? 'usedByPlaces' : 'usedBy', { count: plan.accountCount })}
        action={plan.archivedAt ? <Chip tone="warn">{t('archived')}</Chip> : null}
      />
      <PlanForm
        plan={plan}
        agents={await planAgentChoices(user.staffId, locale)}
        memberPlans={memberPlanChoices(items, locale, plan.memberPlanId)}
      />
    </>
  );
}
