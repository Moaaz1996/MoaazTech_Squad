import { setRequestLocale } from 'next-intl/server';

import { knowledgePage, lostKey } from '@/app/_server/knowledge-page';
import { currentUser } from '@/app/_server/session';
import { KbManager } from '@/components/kb-manager';
import { LostKnowledge } from '@/components/knowledge-sharing';

/** Knowledge → Knowledge items (US-022, US-025, US-048, US-059): items, their access and their Trash. */
export default async function KnowledgeItemsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const { agents, team, lost } = await knowledgePage(user.userId);
  return (
    <>
      <LostKnowledge lost={lost} agents={agents} />
      <KbManager key={lostKey(lost)} agents={agents} team={team} tab="items" />
    </>
  );
}
