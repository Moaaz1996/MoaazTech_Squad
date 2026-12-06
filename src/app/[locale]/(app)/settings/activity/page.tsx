import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { intlLocaleOf, isLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/card';
import { Table } from '@/components/ui/table';

const KNOWN_EVENTS = new Set([
  'sign_in',
  'sign_in_failed',
  'lockout',
  'mfa_enrolled',
  'sign_out',
  'key_added',
  'key_removed',
  'channel_linked',
  'channel_unlinked',
  'export_requested',
  'export_downloaded',
  'delete_everything',
  'settings_changed',
  'agent_deleted',
]);

/** US-057 (FR-067, API-105, RULE-072): sign-ins and sensitive changes with times; no content; kept 365 days. */
export default async function ActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user || !isLocale(locale)) return null; // the layout redirects signed-out visitors
  const t = await getTranslations('activity');
  const raw = (await searchParams).cursor;
  const cursor = typeof raw === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(raw) ? raw : undefined;
  const c = container();
  const settings = await c.settings.get(user.accountId);
  let page: Awaited<ReturnType<typeof c.activityLog.list>>;
  try {
    page = await c.activityLog.list(user.accountId, { cursor, limit: 50 });
  } catch {
    page = await c.activityLog.list(user.accountId, { limit: 50 });
  }
  const format = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    dateStyle: 'medium',
    timeStyle: 'medium',
    hourCycle: 'h23',
    timeZone: settings.timeZone,
  });
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <Table
        caption={t('title')}
        captionHidden
        testId="activity-log"
        rows={page.items}
        rowKey={(entry) => entry.id}
        empty={t('empty')}
        mobile="cards"
        columns={[
          {
            key: 'when',
            header: t('when'),
            className: 'whitespace-nowrap tabular-nums',
            cell: (entry) => <bdi>{format.format(new Date(entry.createdAt))}</bdi>,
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
          href={`/settings/activity?cursor=${page.nextCursor}`}
          className={`mt-4 ${buttonClasses('secondary')}`}
        >
          {t('older')}
        </Link>
      ) : null}
    </>
  );
}
