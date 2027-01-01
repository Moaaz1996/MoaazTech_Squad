import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage } from '@/app/_server/rows';
import { staffPage } from '@/app/_server/staff-pages';
import { errorArea } from '@/components/admin/error-area';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { nonCredentialFormProps, nonCredentialInputProps } from '@/components/form-fields';
import { FormMessage } from '@/components/form-message';
import { AddressPages } from '@/components/ui/address-pages';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/card';
import { INPUT_INLINE, LINK } from '@/components/ui/field';
import { FilterBar } from '@/components/ui/filter-bar';
import { Table } from '@/components/ui/table';
import { intlLocaleOf, toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { localDateRange } from '@/lib/time/local';
import { DEFAULT_TIME_ZONE, formatDateTime } from '@/lib/time/zones';
import { errorLogQuerySchema, type ErrorLogQuery } from '@/modules/staff';
import { staffCan } from '@/modules/staff-auth';

const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/** US-118 (API-185; RULE-125): errors in groups, newest first; ids and codes only, never content (EC-219). */
export default async function ErrorLogsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('admin.errorLogs');
  const page = await staffPage(locale, 'errors.view');
  if (!page) return <NoStaffPermission title={t('title')} />;

  // A filter the page cannot use is left out; a reference that cannot be one is said.
  const search = await searchParams;
  const one = (key: string) => {
    const value = search[key];
    return typeof value === 'string' && value !== '' ? value : undefined;
  };
  const { page: wantedPage, rows } = await listPage('error-logs', search);
  const query: ErrorLogQuery = errorLogQuerySchema.parse({ page: wantedPage, limit: rows });
  for (const key of ['reference', 'accountId', 'userId', 'action', 'code'] as const) {
    const parsed = errorLogQuerySchema.safeParse({ [key]: one(key) });
    if (parsed.success) Object.assign(query, { [key]: parsed.data[key] });
  }
  const asked = one('reference');
  const day = (key: string) => (DATE.test(one(key) ?? '') ? one(key) : undefined);
  const from = day('from');
  const to = day('to');
  if (!(from && to && from > to)) {
    const range = localDateRange(from, to, DEFAULT_TIME_ZONE);
    query.from = range.start?.toISOString();
    query.to = range.end?.toISOString();
  }

  const { staff } = container();
  const [log, filters] = await Promise.all([
    staff.errorLog(page.call, query).catch(() =>
      // An account that is gone: the log without it.
      staff.errorLog(page.call, { ...query, accountId: undefined }),
    ),
    staff.errorLogFilters(page.user.staffId),
  ]);
  const mayOpenAccounts = staffCan(page.user, 'accounts.view');
  const accounts = await staff.accountNames([
    ...new Set([
      ...log.items.flatMap((e) => (e.accountId ? [e.accountId] : [])),
      ...(query.accountId ? [query.accountId] : []),
    ]),
  ]);
  const { reference, accountId, userId, action, code } = query;
  const wanted = Object.fromEntries(
    Object.entries({ reference, accountId, userId, action, code, from, to }).filter(([, value]) => value),
  ) as Record<string, string>;
  const number = new Intl.NumberFormat(intlLocaleOf(locale));
  const area = (name: string) => t(`area_${errorArea(name)}`);
  const hidden = Object.entries(wanted).filter(([key]) => key !== 'reference');

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <form
        {...nonCredentialFormProps}
        method="get"
        role="search"
        className="mb-4 flex flex-wrap items-end gap-2"
      >
        <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium sm:max-w-xs">
          {t('reference')}
          <input
            {...nonCredentialInputProps}
            key={asked}
            type="search"
            name="reference"
            defaultValue={reference ?? asked}
            maxLength={20}
            dir="ltr"
            placeholder="7F3K-92QD"
            className={INPUT_INLINE}
          />
        </label>
        {hidden.map(([name, value]) => (
          <input {...nonCredentialInputProps} key={name} type="hidden" name={name} value={value} />
        ))}
        <Button type="submit" variant="secondary" size="sm">
          {t('search')}
        </Button>
      </form>
      {asked && !reference ? <FormMessage kind="error">{t('badReference')}</FormMessage> : null}
      <div className="mb-4">
        <FilterBar
          label={t('filters')}
          testId="error-filters"
          resultText={t('count', { count: log.paging?.total ?? 0 })}
          rangeError={t('rangeError')}
          resetParams={['page']}
          fields={[
            ...(accountId
              ? [
                  {
                    type: 'select' as const,
                    name: 'accountId',
                    label: t('account'),
                    allLabel: t('everyAccount'),
                    value: accountId,
                    options: [{ value: accountId, label: accounts.get(accountId) ?? accountId }],
                  },
                ]
              : []),
            {
              type: 'select',
              name: 'action',
              label: t('where'),
              allLabel: t('everywhere'),
              value: action ?? '',
              options: filters.actions.map((value) => ({ value, label: `${area(value)}: ${value}` })),
            },
            {
              type: 'select',
              name: 'code',
              label: t('code'),
              allLabel: t('everyCode'),
              value: code ?? '',
              options: filters.codes.map((value) => ({ value, label: value })),
            },
            { type: 'date', name: 'from', label: t('from'), value: from ?? '' },
            { type: 'date', name: 'to', label: t('to'), value: to ?? '' },
          ]}
        />
      </div>
      <Table
        caption={t('title')}
        captionHidden
        testId="error-log"
        rows={log.items}
        rowKey={(e) => e.id}
        empty={Object.keys(wanted).length > 0 ? t('emptyFiltered') : t('empty')}
        columns={[
          {
            key: 'last',
            header: t('last'),
            className: 'whitespace-nowrap',
            cell: (e) => <bdi>{formatDateTime(new Date(e.lastAt), locale, DEFAULT_TIME_ZONE)}</bdi>,
          },
          {
            key: 'times',
            header: t('times'),
            cell: (e) => number.format(e.count),
          },
          {
            key: 'where',
            header: t('where'),
            cell: (e) => (
              <span className="grid gap-1">
                {area(e.action)}
                <code dir="ltr" className="break-all text-start text-xs text-mute">
                  {e.action}
                </code>
              </span>
            ),
          },
          {
            key: 'code',
            header: t('code'),
            cell: (e) => (
              <code dir="ltr" className="break-all text-xs">
                {e.code}
              </code>
            ),
          },
          {
            key: 'account',
            header: t('account'),
            cell: (e) => {
              const name = e.accountId ? (accounts.get(e.accountId) ?? e.accountId) : t('nobody');
              return (
                <span className="grid gap-1 break-all">
                  {e.accountId && mayOpenAccounts && accounts.has(e.accountId) ? (
                    <Link href={`/admin/accounts/${e.accountId}`} prefetch={false} className={LINK}>
                      <bdi>{name}</bdi>
                    </Link>
                  ) : (
                    <bdi>{name}</bdi>
                  )}
                  {e.userEmail && e.userEmail !== name ? (
                    <bdi className="text-xs text-mute">{e.userEmail}</bdi>
                  ) : null}
                </span>
              );
            },
          },
          {
            key: 'references',
            header: t('references'),
            cell: (e) => (
              <span dir="ltr" className="flex flex-wrap gap-x-2 text-xs rtl:justify-end">
                {e.references.slice(0, 3).map((id) => (
                  <code key={id} className="whitespace-nowrap">
                    {id}
                  </code>
                ))}
                {e.count > 3 && e.references.length > 3 ? <span aria-hidden>…</span> : null}
              </span>
            ),
          },
        ]}
      />
      <AddressPages list="error-logs" name={t('title')} paging={log.paging} rows={rows} />
    </>
  );
}
