import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { coordinatorUser } from '@/app/_server/session';
import { RemindersScreen } from '@/components/coordinator-screens';

/** US-033: reminders (API-068..073). */
export default async function RemindersPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const user = await coordinatorUser();
  if (!user) return null;
  const c = container();
  const [page, settings] = await Promise.all([
    c.coordinator.listReminders(user.accountId, { limit: 50 }),
    c.settings.get(user.accountId),
  ]);
  return <RemindersScreen initial={page} timeZone={settings.timeZone} />;
}
