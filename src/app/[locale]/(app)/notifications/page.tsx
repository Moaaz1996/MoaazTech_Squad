import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { NotificationCentre } from '@/components/notification-centre';
import { isLocale } from '@/lib/i18n/config';

/** US-039 notification centre (FR-041): read/unread state and delivery failures. */
export default async function NotificationsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user || !isLocale(locale)) return null; // the layout redirects signed-out visitors
  const c = container();
  const [page, settings] = await Promise.all([
    c.notifications.list(user.accountId, { limit: 20 }),
    c.settings.get(user.accountId),
  ]);
  return <NotificationCentre initial={page} timeZone={settings.timeZone} />;
}
