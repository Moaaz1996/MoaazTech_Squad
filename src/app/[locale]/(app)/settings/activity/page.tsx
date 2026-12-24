import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentAdmin } from '@/app/_server/session';
import { intlLocaleOf, isLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { ACTIVITY_EVENTS, activityQuerySchema, type ActivityFilters } from '@/modules/privacy';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/card';
import { FilterBar } from '@/components/ui/filter-bar';
import { Table } from '@/components/ui/table';

const KNOWN_EVENTS = new Set<string>(ACTIVITY_EVENTS);

/**
 * US-057 (FR-067, API-105, RULE-072): sign-ins and sensitive changes with times; no content; kept 365 days.
 * CR-012 (US-071, FR-105, D-11): filters by event and by dates (owner's time zone) and the order by time (the
 * "When" header), run on the server over the whole log and kept in the page address; paging keeps them.
 */
export default async function ActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentAdmin();
  if (!user || !isLocale(locale)) return null; // the layout redirects signed-out visitors
  const t = await getTranslations('activity');
  const search = await searchParams;
  const one = (key: string) => (typeof search[key] === 'string' ? (search[key] as string) : undefined);
  const raw = one('cursor');
  const cursor = typeof raw === 'string' && /^[A-Za-z0-9_-]{1,2000}$/.test(raw) ? raw : undefined;
  // Filters the page cannot use (unknown event, not a date) are left out.
  const parsed = (input: Record<string, unknown>) => {
    const result = activityQuerySchema.safeParse(input);
    return result.success ? result.data : undefined;
  };
  const event = parsed({ event: [one('event')] })?.event;
  const from = parsed({ from: one('from') })?.from;
  const to = parsed({ to: one('to') })?.to;
  const order = parsed({ order: one('order') })?.order;
  const wanted = { event, from, to, order };

  const c = container();
  const settings = await c.settings.get(user.accountId);
  let page: Awaited<ReturnType<typeof c.activityLog.list>>;
  let rangeRefused = false;
  try {
    page = await c.activityLog.list(user.accountId, { ...wanted, cursor, limit: 50 });
  } catch {
    // A stale cursor starts again from the first page; "from" after "to" shows the error and no date filter.
    rangeRefused = Boolean(from && to && from > to);
    page = await c.activityLog.list(user.accountId, {
      ...wanted,
      ...(rangeRefused ? { from: undefined, to: undefined } : {}),
      limit: 50,
    });
  }
  const filters: ActivityFilters = page.filters;
  const format = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    dateStyle: 'medium',
    timeStyle: 'medium',
    hourCycle: 'h23',
    timeZone: settings.timeZone,
  });
  const ascending = filters.order === 'asc';
  const nextQuery = new URLSearchParams();
  for (const e of filters.events ?? []) nextQuery.append('event', e);
  if (filters.from) nextQuery.set('from', filters.from);
  if (filters.to) nextQuery.set('to', filters.to);
  if (ascending) nextQuery.set('order', 'asc');
  if (page.nextCursor) nextQuery.set('cursor', page.nextCursor);
  const filtered = Boolean(filters.events || filters.from || filters.to);

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <div className="mb-4">
        <FilterBar
          label={t('filtersLabel')}
          testId="activity-filters"
          resultText={t('count', { count: page.items.length })}
          rangeError={t('rangeError')}
          resetParams={['cursor']}
          fields={[
            {
              type: 'select',
              name: 'event',
              label: t('event'),
              allLabel: t('allEvents'),
              value: filters.events?.length === 1 ? (filters.events[0] ?? '') : '',
              testId: 'activity-filter-event',
              options: ACTIVITY_EVENTS.map((e) => ({ value: e, label: t(`event_${e}`) })),
            },
            {
              type: 'date',
              name: 'from',
              label: t('from'),
              value: filters.from ?? '',
              testId: 'activity-filter-from',
            },
            {
              type: 'date',
              name: 'to',
              label: t('to'),
              value: filters.to ?? '',
              testId: 'activity-filter-to',
            },
          ]}
        />
        {rangeRefused ? (
          <p role="alert" className="mt-2 text-sm text-err" data-testid="activity-range-refused">
            {t('rangeError')}
          </p>
        ) : null}
      </div>
      <Table
        caption={t('title')}
        captionHidden
        testId="activity-log"
        rows={page.items}
        rowKey={(entry) => entry.id}
        empty={filtered ? t('emptyFiltered') : t('empty')}
        mobile="cards"
        sort={{
          param: 'order',
          encode: 'order',
          state: { key: 'when', direction: ascending ? 'ascending' : 'descending' },
          resetParams: ['cursor'],
        }}
        columns={[
          {
            key: 'when',
            header: t('when'),
            className: 'whitespace-nowrap tabular-nums',
            cell: (entry) => <bdi>{format.format(new Date(entry.createdAt))}</bdi>,
            sort: { kind: 'date' },
          },
          {
            key: 'event',
            header: t('event'),
            className: 'font-medium',
            cell: (entry) => (
              <span data-event={entry.event}>
                {KNOWN_EVENTS.has(entry.event) ? t(`event_${entry.event}`) : entry.event}
              </span>
            ),
          },
          {
            key: 'device',
            header: t('device'),
            className: 'text-mute max-w-[28rem] break-words',
            cell: (entry) => <bdi dir="ltr">{entry.userAgent ?? '—'}</bdi>,
          },
        ]}
      />
      {page.nextCursor ? (
        <Link
          href={`/settings/activity?${nextQuery.toString()}`}
          data-testid="activity-next"
          className={`mt-4 ${buttonClasses('secondary')}`}
        >
          {ascending ? t('newer') : t('older')}
        </Link>
      ) : null}
    </>
  );
}
