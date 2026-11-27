import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { intlLocaleOf, isLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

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
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      <p className="mt-2 max-w-prose text-slate-700">{t('intro')}</p>
      {page.items.length === 0 ? (
        <p className="mt-6 text-slate-700">{t('empty')}</p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full text-sm" data-testid="activity-log">
            <caption className="sr-only">{t('title')}</caption>
            <thead>
              <tr className="border-b border-slate-200">
                <th scope="col" className="px-2 py-2 text-start">
                  {t('when')}
                </th>
                <th scope="col" className="px-2 py-2 text-start">
                  {t('event')}
                </th>
                <th scope="col" className="px-2 py-2 text-start">
                  {t('device')}
                </th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((entry) => (
                <tr key={entry.id} className="border-b border-slate-100">
                  <td className="px-2 py-2">
                    <bdi dir="ltr">{format.format(new Date(entry.createdAt))}</bdi>
                  </td>
                  <td className="px-2 py-2" data-event={entry.event}>
                    {KNOWN_EVENTS.has(entry.event) ? t(`event_${entry.event}`) : entry.event}
                  </td>
                  <td className="px-2 py-2 text-slate-700">
                    <bdi dir="ltr">{entry.userAgent ?? '—'}</bdi>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {page.nextCursor ? (
        <Link
          href={`/settings/activity?cursor=${page.nextCursor}`}
          className="mt-4 inline-block rounded-md border border-slate-300 bg-white px-4 py-2 hover:bg-slate-50"
        >
          {t('older')}
        </Link>
      ) : null}
    </>
  );
}
