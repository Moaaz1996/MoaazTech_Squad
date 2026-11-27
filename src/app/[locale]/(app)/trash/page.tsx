import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { TrashList } from '@/components/trash-list';

/** RULE-008 / RULE-064: the Trash for conversations, knowledge, documents, notes, tasks and meetings. */
export default async function TrashPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const c = container();
  const [page, settings] = await Promise.all([
    c.trash.list(user.accountId, { limit: 50 }),
    c.settings.get(user.accountId),
  ]);
  return <TrashList initial={page.items} nextCursor={page.nextCursor} timeZone={settings.timeZone} />;
}
