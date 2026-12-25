import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { platformOwnerPage } from '@/app/_server/staff-pages';
import { auditChanges } from '@/components/admin/audit-changes';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { LINK } from '@/components/ui/field';
import { FilterBar } from '@/components/ui/filter-bar';
import { Table } from '@/components/ui/table';
import { toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { localDateRange } from '@/lib/time/local';
import { DEFAULT_TIME_ZONE, formatDateTime } from '@/lib/time/zones';
import { auditListQuerySchema, STAFF_AUDIT_ACTIONS } from '@/modules/staff-auth';

const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const PAGE_SIZE = 50;

/** US-117 (API-184; RULE-117): what the staff did, newest first. Platform owner only, and only to read. */
export default async function AuditLogPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('admin.audit');
  if (!(await platformOwnerPage(locale, 'audit.view'))) return <NoStaffPermission title={t('title')} />;

  // A filter the page cannot use is left out.
  const search = await searchParams;
  const one = (key: string) => {
    const value = search[key];
    return typeof value === 'string' && value !== '' ? value : undefined;
  };
  const query = auditListQuerySchema.parse({ limit: PAGE_SIZE });
  for (const key of ['actor', 'accountId', 'action', 'outcome', 'cursor'] as const) {
    const parsed = auditListQuerySchema.safeParse({ [key]: one(key) });
    if (parsed.success) Object.assign(query, { [key]: parsed.data[key] });
  }
  const day = (key: string) => (DATE.test(one(key) ?? '') ? one(key) : undefined);
  const from = day('from');
  const to = day('to');
  const rangeRefused = Boolean(from && to && from > to);
  if (!rangeRefused) {
    const range = localDateRange(from, to, DEFAULT_TIME_ZONE);
    query.from = range.start?.toISOString();
    query.to = range.end?.toISOString();
  }

  const { staffTeam, staff } = container();
  const [log, actors] = await Promise.all([
    staffTeam.audit(query).catch(() => staffTeam.audit({ ...query, cursor: undefined })),
    staffTeam.auditActors(),
  ]);
  const accounts = await staff.accountNames([
    ...new Set(log.items.flatMap((i) => (i.accountId ? [i.accountId] : []))),
  ]);
  const { actor, accountId, action, outcome } = query;
  const filters = Object.fromEntries(
    Object.entries({ actor, accountId, action, outcome, from, to }).filter(([, value]) => value),
  ) as Record<string, string>;
  const actionName = (name: string) => {
    const key = `action_${name.replace('.', '_')}` as 'action_staff_sign_in';
    return t.has(key) ? t(key) : name;
  };
  const label = (kind: 'field' | 'value', name: string) => {
    const key = `${kind}_${name.replaceAll('.', '_')}` as 'field_state';
    return t.has(key) ? t(key) : name;
  };

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <div className="mb-4">
        <FilterBar
          label={t('filters')}
          testId="audit-filters"
          resultText={t('count', { count: log.items.length })}
          rangeError={t('rangeError')}
          resetParams={['cursor']}
          fields={[
            {
              type: 'select',
              name: 'actor',
              label: t('who'),
              allLabel: t('everybody'),
              value: actor ?? '',
              options: actors.map((a) => ({ value: a.id, label: a.email })),
            },
            {
              type: 'select',
              name: 'action',
              label: t('action'),
              allLabel: t('everyAction'),
              value: action ?? '',
              options: STAFF_AUDIT_ACTIONS.map((value) => ({ value, label: actionName(value) })),
            },
            {
              type: 'select',
              name: 'outcome',
              label: t('outcome'),
              allLabel: t('everyOutcome'),
              value: outcome ?? '',
              options: (['done', 'refused'] as const).map((value) => ({ value, label: t(value) })),
            },
            { type: 'date', name: 'from', label: t('from'), value: from ?? '' },
            { type: 'date', name: 'to', label: t('to'), value: to ?? '' },
          ]}
        />
      </div>
      <Table
        caption={t('title')}
        captionHidden
        testId="audit-log"
        rows={log.items}
        rowKey={(i) => i.id}
        empty={Object.keys(filters).length > 0 ? t('emptyFiltered') : t('empty')}
        columns={[
          {
            key: 'at',
            header: t('when'),
            className: 'whitespace-nowrap',
            cell: (i) => <bdi>{formatDateTime(new Date(i.at), locale, DEFAULT_TIME_ZONE)}</bdi>,
          },
          {
            key: 'who',
            header: t('who'),
            cell: (i) => (
              <bdi dir="auto" className="break-all">
                {i.actorEmail ?? t('system')}
              </bdi>
            ),
          },
          {
            key: 'action',
            header: t('action'),
            cell: (i) => (
              <span className="flex flex-wrap items-center gap-2">
                {actionName(i.action)}
                {i.outcome === 'refused' ? <Chip tone="err">{t('refused')}</Chip> : null}
              </span>
            ),
          },
          {
            key: 'target',
            header: t('target'),
            cell: (i) =>
              i.accountId && accounts.has(i.accountId) ? (
                // No prefetch: opening an account is written to this log.
                <Link href={`/admin/accounts/${i.accountId}`} prefetch={false} className={LINK}>
                  <bdi>{accounts.get(i.accountId)}</bdi>
                </Link>
              ) : (
                <bdi className="break-all">{i.targetEmail ?? i.accountId ?? '-'}</bdi>
              ),
          },
          {
            key: 'details',
            header: t('details'),
            cell: (i) => {
              const changes = auditChanges(i.before, i.after, label);
              return (
                <span className="grid gap-1 break-words">
                  {i.reason ? <bdi>{t('because', { reason: i.reason })}</bdi> : null}
                  {changes.map(({ name, before, after }) => (
                    <span key={name} className="text-xs text-mute">
                      {name}: {before === null ? null : <bdi>{before}</bdi>}
                      {before !== null && after !== null ? t('becomes') : null}
                      {after === null ? null : <bdi>{after}</bdi>}
                    </span>
                  ))}
                  {!i.reason && changes.length === 0 ? '-' : null}
                </span>
              );
            },
          },
        ]}
      />
      {query.cursor || log.nextCursor ? (
        <nav aria-label={t('pages')} className="mt-4 flex flex-wrap gap-2">
          {query.cursor ? (
            <Link
              href={{ pathname: '/admin/audit-log', query: filters }}
              prefetch={false}
              className={buttonClasses('secondary', 'sm')}
            >
              {t('newest')}
            </Link>
          ) : null}
          {log.nextCursor ? (
            <Link
              href={{ pathname: '/admin/audit-log', query: { ...filters, cursor: log.nextCursor } }}
              prefetch={false}
              className={buttonClasses('secondary', 'sm')}
            >
              {t('older')}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
