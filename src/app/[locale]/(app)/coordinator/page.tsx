import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { coordinatorUser } from '@/app/_server/session';
import { AgendaScreen } from '@/components/coordinator-screens';

/** US-034 TC-113: today's agenda (API-078). */
export default async function TodayPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const user = await coordinatorUser();
  if (!user) return null; // the layout redirects signed-out visitors
  return <AgendaScreen agenda={await container().coordinator.today(user.accountId)} />;
}
