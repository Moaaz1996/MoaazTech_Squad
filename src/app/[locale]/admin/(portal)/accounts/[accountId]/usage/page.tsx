import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { container } from '@/app/_server/container';
import { staffPage } from '@/app/_server/staff-pages';
import { CursorPages } from '@/components/admin/cursor-pages';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { PageHeader } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { FilterBar } from '@/components/ui/filter-bar';
import { Table } from '@/components/ui/table';
import { isAppError } from '@/lib/errors';
import { intlLocaleOf, toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { DEFAULT_TIME_ZONE, formatDateTime } from '@/lib/time/zones';
import { agentUsageQuerySchema, staffAccountIdSchema } from '@/modules/staff';
import { staffCan } from '@/modules/staff-auth';

const PAGE_SIZE = 50;

/**
 * US-122 (API-171; RULE-129, EC-230): which member uses which agent, how often and when last. Counts and dates only; opening
 * it is written to the audit log first.
 */
export default async function AgentUsagePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale: raw, accountId } = await params;
  const locale = toLocale(raw);
  setRequestLocale(locale);
  const t = await getTranslations('admin.agentUsage');
  const page = await staffPage(locale, 'usage.view');
  if (!page) return <NoStaffPermission title={t('title')} />;
  if (!staffAccountIdSchema.safeParse(accountId).success) notFound();

  const search = await searchParams;
  const { from, to } = search;
  const dates = agentUsageQuerySchema.safeParse({ from: from || undefined, to: to || undefined });
  const query = {
    ...(dates.success ? dates.data : agentUsageQuerySchema.parse({})),
    limit: PAGE_SIZE,
  };
  const cursor = typeof search.cursor === 'string' ? search.cursor : undefined;
  const { staff } = container();
  const read = (at: string | undefined) =>
    staff.agentUsage(page.call, accountId, { ...query, cursor: at }, DEFAULT_TIME_ZONE);
  const usage = await read(cursor).catch((error: unknown) => {
    if (isAppError(error) && error.code === 'NOT_FOUND') notFound();
    if (isAppError(error) && error.code === 'VALIDATION_FAILED') return read(undefined);
    throw error;
  });
  const mayOpenAccount = staffCan(page.user, 'accounts.view');
  // The address of a person needs its own permission (RULE-115); without it the list shows the id.
  const people = staffCan(page.user, 'members.view')
    ? await staff.memberNames(accountId, [...new Set(usage.items.map((u) => u.userId))])
    : new Map<string, string>();
  const name = (await staff.accountNames([accountId])).get(accountId) ?? accountId;
  const number = new Intl.NumberFormat(intlLocaleOf(locale));
  const wanted = { ...(query.from ? { from: query.from } : {}), ...(query.to ? { to: query.to } : {}) };

  return (
    <>
      {mayOpenAccount ? (
        <p className="mb-3 text-sm">
          <Link href={`/admin/accounts/${accountId}`} prefetch={false} className={LINK}>
            <bdi>{name}</bdi>
          </Link>
        </p>
      ) : null}
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <div className="mb-4">
        <FilterBar
          label={t('filters')}
          testId="usage-filters"
          resultText={t('count', { count: usage.items.length })}
          rangeError={t('rangeError')}
          resetParams={['cursor']}
          fields={[
            { type: 'date', name: 'from', label: t('from'), value: query.from ?? '' },
            { type: 'date', name: 'to', label: t('to'), value: query.to ?? '' },
          ]}
        />
      </div>
      <Table
        caption={t('title')}
        captionHidden
        testId="agent-usage"
        rows={usage.items}
        rowKey={(u) => `${u.userId}:${u.agentId}`}
        empty={t('empty')}
        columns={[
          {
            key: 'person',
            header: t('person'),
            cell: (u) => <bdi className="break-all">{people.get(u.userId) ?? u.userId}</bdi>,
          },
          { key: 'agent', header: t('agent'), cell: (u) => <bdi>{u.agentName}</bdi> },
          { key: 'answers', header: t('answers'), cell: (u) => number.format(u.messages) },
          { key: 'tokens', header: t('tokens'), cell: (u) => number.format(u.aiTokens) },
          {
            key: 'last',
            header: t('last'),
            className: 'whitespace-nowrap',
            cell: (u) =>
              u.lastUsedAt ? (
                <bdi>{formatDateTime(new Date(u.lastUsedAt), locale, DEFAULT_TIME_ZONE)}</bdi>
              ) : (
                '-'
              ),
          },
        ]}
      />
      <CursorPages
        pathname={`/admin/accounts/${accountId}/usage`}
        query={wanted}
        cursor={cursor}
        nextCursor={usage.nextCursor}
      />
    </>
  );
}
