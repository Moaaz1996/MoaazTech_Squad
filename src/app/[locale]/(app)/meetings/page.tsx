import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage } from '@/app/_server/rows';
import { currentUser } from '@/app/_server/session';
import { MeetingsScreen } from '@/components/meeting-screens';

/** US-035..US-038: record or upload a meeting; the list of meetings (API-083, API-087). */
export default async function MeetingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  setRequestLocale((await params).locale);
  const user = await currentUser();
  if (!user) return null;
  const c = container();
  const { page: wantedPage, rows } = await listPage('meetings', searchParams);
  const [page, settings, storage] = await Promise.all([
    c.meetings.list(user.accountId, { page: wantedPage, limit: rows }),
    c.settings.get(user.accountId),
    c.storage.use(), // RULE-179: how much video still fits
  ]);
  return <MeetingsScreen initial={page} rows={rows} storage={storage} timeZone={settings.timeZone} />;
}
