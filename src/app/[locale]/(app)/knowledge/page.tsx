import { setRequestLocale } from 'next-intl/server';

import { agentChoices, uploadNoticeFor } from '@/app/_server/knowledge-page';
import { currentUser } from '@/app/_server/session';
import { KnowledgeFiles } from '@/components/knowledge-files';

/** Knowledge → Files (US-058, US-059, US-060; FR-095..FR-097): knowledge files, their agents and their Trash. */
export default async function KnowledgeFilesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const [agents, uploadNotice] = await Promise.all([
    agentChoices(user.accountId),
    uploadNoticeFor(user.accountId),
  ]);
  return <KnowledgeFiles agents={agents} uploadNotice={uploadNotice} />;
}
