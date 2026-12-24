import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { coordinatorUser } from '@/app/_server/session';
import { NotesScreen } from '@/components/coordinator-screens';

/** US-032: notes (API-079..082). */
export default async function NotesPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const user = await coordinatorUser();
  if (!user) return null;
  const c = container();
  const [page, settings] = await Promise.all([
    c.coordinator.listNotes(user.accountId, { limit: 50 }),
    c.settings.get(user.accountId),
  ]);
  return <NotesScreen initial={page} timeZone={settings.timeZone} />;
}
