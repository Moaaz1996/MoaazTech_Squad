import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { staffPage } from '@/app/_server/staff-pages';
import { CursorPages } from '@/components/admin/cursor-pages';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { CARD, PageHeader } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { FilterBar } from '@/components/ui/filter-bar';
import { Table } from '@/components/ui/table';
import { isAppError } from '@/lib/errors';
import { intlLocaleOf, toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { DEFAULT_TIME_ZONE, formatDateTime } from '@/lib/time/zones';
import { searchUsageQuerySchema } from '@/modules/staff';
import { staffCan } from '@/modules/staff-auth';

const PAGE_SIZE = 50;
const MONTHS_BACK = 12;
const SHARES = ['50', '80', '100'];

/** US-126 (API-209; RULE-131, RULE-116): the web searches of all accounts in a month. Numbers only. */
export default async function SearchUsagePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('admin.searchUsage');
  const page = await staffPage(locale, 'usage.view');
  if (!page) return <NoStaffPermission title={t('title')} />;

  // A filter the page cannot use is left out.
  const search = await searchParams;
  const query = searchUsageQuerySchema.parse({ limit: PAGE_SIZE });
  for (const key of ['month', 'atLeastPercent'] as const) {
    const one = searchUsageQuerySchema.safeParse({ [key]: search[key] || undefined });
    if (one.success) Object.assign(query, { [key]: one.data[key] });
  }
  const cursor = typeof search.cursor === 'string' ? search.cursor : undefined;
  const { staff, clock } = container();
  const read = (at: string | undefined) => staff.searchUsage(page.call, { ...query, cursor: at });
  const usage = await read(cursor).catch((error: unknown) => {
    if (isAppError(error) && error.code === 'VALIDATION_FAILED') return read(undefined);
    throw error;
  });

  const number = new Intl.NumberFormat(intlLocaleOf(locale));
  const monthName = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const now = clock.now();
  const months = Array.from({ length: MONTHS_BACK }, (_, back) => {
    const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    return { value: first.toISOString().slice(0, 10), label: monthName.format(first) };
  });
  const thisMonth = months[0]?.value;
  const mayOpenAccount = staffCan(page.user, 'accounts.view');
  const names = mayOpenAccount
    ? await staff.accountNames(usage.items.map((u) => u.accountId))
    : new Map<string, string>();
  const totals = [
    ['totalPlatform', usage.totals.platformUsed],
    ['totalProvider', usage.totals.providerUsed],
    ['totalAtLimit', usage.totals.accountsAtLimit],
  ] as const;

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <div className="mb-4">
        <FilterBar
          label={t('filters')}
          testId="search-usage-filters"
          resultText={t('count', { count: usage.items.length })}
          resetParams={['cursor']}
          fields={[
            {
              type: 'select',
              name: 'month',
              label: t('month'),
              allLabel: months[0]?.label ?? '',
              value: usage.periodStart === thisMonth ? '' : usage.periodStart,
              options: months.slice(1),
            },
            {
              type: 'select',
              name: 'atLeastPercent',
              label: t('share'),
              allLabel: t('allShares'),
              value: query.atLeastPercent === undefined ? '' : String(query.atLeastPercent),
              options: SHARES.map((value) => ({ value, label: t('atLeast', { percent: value }) })),
            },
          ]}
        />
      </div>
      <dl className="mb-4 grid gap-3 sm:grid-cols-3" data-testid="search-usage-totals">
        {totals.map(([key, value]) => (
          <div key={key} className={`${CARD} p-4`}>
            <dt className="text-sm text-mute">{t(key)}</dt>
            <dd className="font-display text-xl font-bold tabular-nums">{number.format(value)}</dd>
          </div>
        ))}
      </dl>
      {usage.periodStart === thisMonth ? null : <p className="mb-3 text-sm text-mute">{t('pastNote')}</p>}
      <Table
        caption={t('title')}
        captionHidden
        testId="search-usage"
        rows={usage.items}
        rowKey={(u) => u.accountId}
        rowHeader
        empty={t('empty')}
        columns={[
          {
            key: 'account',
            header: t('account'),
            cell: (u) =>
              mayOpenAccount ? (
                <Link href={`/admin/accounts/${u.accountId}`} prefetch={false} className={LINK}>
                  <bdi className="break-all">{names.get(u.accountId) ?? u.name ?? u.accountId}</bdi>
                </Link>
              ) : (
                <bdi className="break-all">{u.name ?? u.accountId}</bdi>
              ),
          },
          { key: 'type', header: t('type'), cell: (u) => t(`type_${u.type}`) },
          { key: 'plan', header: t('plan'), cell: (u) => u.planName ?? '-' },
          {
            key: 'used',
            header: t('used'),
            cell: (u) => t('usedOf', { used: u.platformUsed, limit: u.platformLimit }),
          },
          { key: 'addOns', header: t('addOns'), cell: (u) => number.format(u.addOnSearchesRemaining) },
          { key: 'provider', header: t('provider'), cell: (u) => number.format(u.providerUsed) },
          {
            key: 'reached',
            header: t('reached'),
            className: 'whitespace-nowrap',
            cell: (u) =>
              u.limitReachedAt ? (
                <bdi>{formatDateTime(new Date(u.limitReachedAt), locale, DEFAULT_TIME_ZONE)}</bdi>
              ) : (
                '-'
              ),
          },
        ]}
      />
      <CursorPages
        pathname="/admin/search-usage"
        query={{
          ...(query.month ? { month: query.month } : {}),
          ...(query.atLeastPercent === undefined ? {} : { atLeastPercent: String(query.atLeastPercent) }),
        }}
        cursor={cursor}
        nextCursor={usage.nextCursor}
      />
    </>
  );
}
