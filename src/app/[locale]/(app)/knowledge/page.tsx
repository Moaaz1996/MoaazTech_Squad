import { setRequestLocale } from 'next-intl/server';

import { knowledgePage, lostKey, uploadNoticeFor } from '@/app/_server/knowledge-page';
import { currentUser } from '@/app/_server/session';
import { KnowledgeFiles } from '@/components/knowledge-files';
import { LostKnowledge } from '@/components/knowledge-sharing';

/** Knowledge → Files (US-058, US-059, US-060; FR-095..FR-097): knowledge files, their agents and their Trash. */
export default async function KnowledgeFilesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const [{ agents, team, lost }, uploadNotice] = await Promise.all([
    knowledgePage(user.userId),
    uploadNoticeFor(user.accountId),
  ]);
  return (
    <>
      <LostKnowledge lost={lost} agents={agents} />
      <KnowledgeFiles key={lostKey(lost)} agents={agents} team={team} uploadNotice={uploadNotice} />
    </>
  );
}
