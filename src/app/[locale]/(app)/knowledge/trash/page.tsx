import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage } from '@/app/_server/rows';
import { currentUser } from '@/app/_server/session';
import { TrashList } from '@/components/trash-list';

/** Knowledge → Trash (US-187, FR-212; RULE-196): the deleted knowledge files and items that this person may see (RULE-158). */
export default async function KnowledgeTrashPage({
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
  const { page: number, rows } = await listPage('knowledge-trash', searchParams);
  const [page, settings] = await Promise.all([
    c.trash.list(user.accountId, { type: 'knowledge', page: number, limit: rows }),
    c.settings.get(user.accountId),
  ]);
  return (
    <TrashList
      knowledge
      initial={page.items}
      paging={page.paging ?? null}
      rows={rows}
      timeZone={settings.timeZone}
    />
  );
}
