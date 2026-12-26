import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { requireStaffPage } from '@/app/_server/staff';
import { planAgentChoices } from '@/app/_server/staff-plan-page';
import { DiscountPanel } from '@/components/admin/discount-panel';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { PlanForm } from '@/components/admin/plan-form';
import { PageHeader } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { LINK } from '@/components/ui/field';
import { toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { localDayBounds } from '@/lib/time/local';
import { DEFAULT_TIME_ZONE } from '@/lib/time/zones';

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
        subtitle={
          <>
            <bdi>{plan.code}</bdi> · {t('usedBy', { count: plan.accountCount })}
          </>
        }
        action={plan.archivedAt ? <Chip tone="warn">{t('archived')}</Chip> : null}
      />
      <PlanForm plan={plan} agents={await planAgentChoices(user.staffId, locale)} />
      {plan.kind === 'paid' ? (
        <DiscountPanel
          of={{ planId: plan.id }}
          discount={plan.discount}
          today={localDayBounds(new Date(), DEFAULT_TIME_ZONE).date}
        />
      ) : null}
    </>
  );
}
