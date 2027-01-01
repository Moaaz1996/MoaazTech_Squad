import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage, pageOfList } from '@/app/_server/rows';
import { requireStaffPage } from '@/app/_server/staff';
import { PriceTag } from '@/components/price-tag';
import { AddressPages } from '@/components/ui/address-pages';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { LINK } from '@/components/ui/field';
import { Table } from '@/components/ui/table';
import { intlLocaleOf, toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

/** US-127, US-142 (API-204; RULE-132, RULE-145): every staff member sees the plans; the platform owner changes them. */
export default async function StaffPlansPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const user = await requireStaffPage(locale);
  const t = await getTranslations('admin.plans');
  const list = await listPage('plans', searchParams);
  const { items, paging } = pageOfList((await container().staff.plans(true)).items, list);
  const number = new Intl.NumberFormat(intlLocaleOf(locale));
  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t(user.isPlatformOwner ? 'intro' : 'introStaff')}
        action={
          user.isPlatformOwner ? (
            <Link href="/admin/plans/new" prefetch={false} className={buttonClasses('primary', 'sm')}>
              {t('new')}
            </Link>
          ) : null
        }
      />
      <Table
        caption={t('title')}
        captionHidden
        testId="staff-plans"
        rows={items}
        rowKey={(p) => p.id}
        rowHeader
        empty={t('empty')}
        columns={[
          {
            key: 'name',
            header: t('name'),
            cell: (p) => {
              const name = <bdi>{locale === 'ar' ? p.nameAr : p.nameEn}</bdi>;
              return user.isPlatformOwner ? (
                <Link href={`/admin/plans/${p.id}`} prefetch={false} className={LINK}>
                  {name}
                </Link>
              ) : (
                name
              );
            },
          },
          { key: 'code', header: t('code'), cell: (p) => <bdi>{p.code}</bdi> },
          { key: 'type', header: t('accountType'), cell: (p) => t(`type_${p.accountType}`) },
          {
            key: 'kind',
            header: t('kind'),
            cell: (p) => (
              <span className="flex flex-wrap gap-1">
                <Chip>
                  {p.trialDays === null ? t(`kind_${p.kind}`) : t('trialOf', { days: p.trialDays })}
                </Chip>
                {p.isDefaultTrial ? <Chip tone="ok">{t('default')}</Chip> : null}
                {p.archivedAt ? <Chip tone="warn">{t('archived')}</Chip> : null}
              </span>
            ),
          },
          {
            key: 'price',
            header: t('prices'),
            cell: (p) =>
              p.pricesNow.length === 0 ? (
                p.kind === 'paid' ? (
                  t('noPrices')
                ) : (
                  '-'
                )
              ) : (
                <span className="grid gap-1">
                  {p.pricesNow.map((price) => (
                    <PriceTag key={price.period} price={price} endsOn={price.discountEndsOn} />
                  ))}
                </span>
              ),
          },
          {
            key: 'agents',
            header: t('agents'),
            cell: (p) =>
              p.agents.all
                ? t('agentsOfAll', { limit: p.limits.enabledAgentLimit })
                : t('agentsOfList', {
                    limit: p.limits.enabledAgentLimit,
                    count: p.agents.agentIds.length,
                  }),
          },
          {
            key: 'accounts',
            header: t('accounts'),
            numeric: true,
            cell: (p) => number.format(p.accountCount),
          },
        ]}
      />
      <AddressPages list="plans" name={t('title')} paging={paging} rows={list.rows} />
    </>
  );
}
