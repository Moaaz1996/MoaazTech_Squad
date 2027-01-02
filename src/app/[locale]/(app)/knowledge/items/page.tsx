import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { knowledgePage, lostKey } from '@/app/_server/knowledge-page';
import { listPage } from '@/app/_server/rows';
import { currentUser } from '@/app/_server/session';
import { KnowledgeItems } from '@/components/knowledge-items';
import { LostKnowledge } from '@/components/knowledge-sharing';

/** Knowledge → Knowledge items (US-022, US-025, US-048, US-059, US-187): items and their access. */
export default async function KnowledgeItemsPage({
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
  const [{ agents, team, lost }, files, { rows }] = await Promise.all([
    knowledgePage(user.userId),
    container().documents.names(user.accountId),
    listPage('kb-items', searchParams),
  ]);
  return (
    <>
      <LostKnowledge lost={lost} agents={agents} />
      <KnowledgeItems key={lostKey(lost)} agents={agents} team={team} files={files} rows={rows} />
    </>
  );
}
