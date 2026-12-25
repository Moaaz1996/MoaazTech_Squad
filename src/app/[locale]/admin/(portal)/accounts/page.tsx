import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { staffPage } from '@/app/_server/staff-pages';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { nonCredentialFormProps, nonCredentialInputProps } from '@/components/form-fields';
import { Button, buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/card';
import { FilterBar } from '@/components/ui/filter-bar';
import { INPUT_INLINE, LINK } from '@/components/ui/field';
import { Table } from '@/components/ui/table';
import { AccountStatusChip } from '@/components/admin/account-status-chip';
import { accountStatus } from '@/lib/account-menu';
import { intlLocaleOf, toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { DEFAULT_TIME_ZONE } from '@/lib/time/zones';
import { accountListQuerySchema } from '@/modules/staff';
import { staffCan } from '@/modules/staff-auth';

const STATES = ['read_only', 'active', 'deactivated', 'deleting'] as const;
const TYPES = ['individual', 'organization'] as const;

/** US-114, US-116 (API-167): the accounts, those that wait for activation first. */
export default async function StaffAccountsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('admin.accounts');
  const page = await staffPage(locale, 'accounts.view');
  if (!page) return <NoStaffPermission title={t('title')} />;

  // A filter the page cannot use is left out.
  const search = await searchParams;
  const query = accountListQuerySchema.parse({});
  for (const key of ['q', 'state', 'type', 'cursor'] as const) {
    const one = accountListQuerySchema.safeParse({ [key]: search[key] || undefined });
    if (one.success) Object.assign(query, { [key]: one.data[key] });
  }
  const { staff } = container();
  const [accounts, waiting] = await Promise.all([
    staff.accounts(query, locale).catch(() => staff.accounts({ ...query, cursor: undefined }, locale)),
    staff.waitingCount(),
  ]);
  const day = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    dateStyle: 'medium',
    timeZone: DEFAULT_TIME_ZONE,
  });
  const filters = {
    ...(query.q ? { q: query.q } : {}),
    ...(query.state ? { state: query.state } : {}),
    ...(query.type ? { type: query.type } : {}),
  };
  const filtered = Object.keys(filters).length > 0;

  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('waiting', { count: waiting })}
        action={
          staffCan(page.user, 'accounts.state') ? (
            <Link href="/admin/logins" prefetch={false} className={buttonClasses('secondary', 'sm')}>
              {t('findLogin')}
            </Link>
          ) : undefined
        }
      />
      <form
        {...nonCredentialFormProps}
        method="get"
        role="search"
        className="mb-4 flex flex-wrap items-end gap-2"
      >
        <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium sm:max-w-sm">
          {t('search')}
          <input
            {...nonCredentialInputProps}
            key={query.q}
            type="search"
            name="q"
            defaultValue={query.q}
            maxLength={120}
            dir="auto"
            className={INPUT_INLINE}
          />
        </label>
        {query.state ? (
          <input {...nonCredentialInputProps} type="hidden" name="state" value={query.state} />
        ) : null}
        {query.type ? (
          <input {...nonCredentialInputProps} type="hidden" name="type" value={query.type} />
        ) : null}
        <Button type="submit" variant="secondary" size="sm">
          {t('searchButton')}
        </Button>
      </form>
      <div className="mb-4">
        <FilterBar
          label={t('filters')}
          testId="account-filters"
          resultText={t('count', { count: accounts.items.length })}
          resetParams={['cursor']}
          fields={[
            {
              type: 'select',
              name: 'state',
              label: t('state'),
              allLabel: t('allStates'),
              value: query.state ?? '',
              options: STATES.map((value) => ({ value, label: t(`state_${value}`) })),
            },
            {
              type: 'select',
              name: 'type',
              label: t('type'),
              allLabel: t('allTypes'),
              value: query.type ?? '',
              options: TYPES.map((value) => ({ value, label: t(`type_${value}`) })),
            },
          ]}
        />
      </div>
      <Table
        caption={t('title')}
        captionHidden
        testId="staff-accounts"
        rows={accounts.items}
        rowKey={(a) => a.accountId}
        rowHeader
        empty={filtered ? t('emptyFiltered') : t('empty')}
        columns={[
          {
            key: 'name',
            header: t('name'),
            cell: (a) => (
              // No prefetch: opening an account is written to the audit log.
              <Link href={`/admin/accounts/${a.accountId}`} prefetch={false} className={LINK}>
                <bdi>{a.name ?? a.ownerEmail ?? a.accountId}</bdi>
              </Link>
            ),
          },
          { key: 'type', header: t('type'), cell: (a) => t(`type_${a.type}`) },
          { key: 'owner', header: t('owner'), cell: (a) => <bdi dir="ltr">{a.ownerEmail ?? '-'}</bdi> },
          {
            key: 'status',
            header: t('state'),
            cell: (a) => <AccountStatusChip status={accountStatus(a)} />,
          },
          { key: 'plan', header: t('plan'), cell: (a) => a.subscription.planName ?? '-' },
          {
            key: 'created',
            header: t('created'),
            className: 'whitespace-nowrap',
            cell: (a) => <bdi>{day.format(new Date(a.createdAt))}</bdi>,
          },
        ]}
      />
      {query.cursor || accounts.nextCursor ? (
        <nav aria-label={t('pages')} className="mt-4 flex flex-wrap gap-2">
          {query.cursor ? (
            <Link
              href={{ pathname: '/admin/accounts', query: filters }}
              prefetch={false}
              className={buttonClasses('secondary', 'sm')}
            >
              {t('first')}
            </Link>
          ) : null}
          {accounts.nextCursor ? (
            <Link
              href={{ pathname: '/admin/accounts', query: { ...filters, cursor: accounts.nextCursor } }}
              prefetch={false}
              className={buttonClasses('secondary', 'sm')}
            >
              {t('next')}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
