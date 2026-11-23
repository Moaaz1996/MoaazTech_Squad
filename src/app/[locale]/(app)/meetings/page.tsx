import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { MeetingsScreen } from '@/components/meeting-screens';

/** US-035..US-038: record or upload a meeting; the list of meetings (API-083, API-087). */
export default async function MeetingsPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const user = await currentUser();
  if (!user) return null;
  const c = container();
  const [page, settings] = await Promise.all([
    c.meetings.list(user.accountId, { limit: 50 }),
    c.settings.get(user.accountId),
  ]);
  return <MeetingsScreen initial={page} timeZone={settings.timeZone} />;
}
