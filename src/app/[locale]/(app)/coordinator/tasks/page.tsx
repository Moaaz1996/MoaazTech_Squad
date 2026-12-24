import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { coordinatorUser } from '@/app/_server/session';
import { TasksScreen } from '@/components/coordinator-screens';

/** US-034: tasks (API-074..077). */
export default async function TasksPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const user = await coordinatorUser();
  if (!user) return null;
  const c = container();
  const [page, settings] = await Promise.all([
    c.coordinator.listTasks(user.accountId, { limit: 100 }),
    c.settings.get(user.accountId),
  ]);
  return <TasksScreen initial={page} timeZone={settings.timeZone} />;
}
