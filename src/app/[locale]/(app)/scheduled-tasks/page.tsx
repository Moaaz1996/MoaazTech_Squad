import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage } from '@/app/_server/rows';
import { currentUser } from '@/app/_server/session';
import { TrackingScreen } from '@/components/tracking-screens';

/** US-028..US-031: tracking tasks, next runs in the owner's zone, run history. */
export default async function ScheduledTasksPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const c = container();
  const [tasks, agents, settings, channels, activeTaskLimit, list, history] = await Promise.all([
    c.scheduler.list(user.accountId),
    c.agents.list(user.accountId, { own: true }),
    c.settings.get(user.accountId),
    c.notifications.channelStatus(user.accountId),
    c.accounts.activeTaskLimit(),
    listPage('tracking', searchParams),
    listPage('tracking-runs', {}),
  ]);
  return (
    <TrackingScreen
      initial={tasks}
      rows={list.rows}
      runRows={history.rows}
      agents={agents.map((a) => ({
        id: a.id,
        nameEn: a.nameEn,
        nameAr: a.nameAr,
        enabled: a.enabled && a.availableToMe,
      }))}
      timeZone={settings.timeZone}
      maxActive={activeTaskLimit}
      telegramLinked={channels.telegramLinked}
      teamsLinked={channels.teamsLinked}
    />
  );
}
