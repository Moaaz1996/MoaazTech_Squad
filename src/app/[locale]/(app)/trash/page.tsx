import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage } from '@/app/_server/rows';
import { currentUser } from '@/app/_server/session';
import { TrashList } from '@/components/trash-list';

/** RULE-008 / RULE-064: the Trash for conversations, knowledge, documents, notes, tasks and meetings. */
export default async function TrashPage({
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
  const { page: number, rows } = await listPage('trash', searchParams);
  const [page, settings] = await Promise.all([
    c.trash.list(user.accountId, { page: number, limit: rows }),
    c.settings.get(user.accountId),
  ]);
  return (
    <TrashList initial={page.items} paging={page.paging ?? null} rows={rows} timeZone={settings.timeZone} />
  );
}
