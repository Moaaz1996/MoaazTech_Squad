import { setRequestLocale } from 'next-intl/server';

import { agentChoices, uploadNoticeFor } from '@/app/_server/knowledge-page';
import { currentUser } from '@/app/_server/session';
import { DocumentsManager } from '@/components/documents-manager';

/** US-019, US-046: documents, knowledge uploads and the document Trash. */
export default async function DocumentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const [agents, uploadNotice] = await Promise.all([
    agentChoices(user.accountId),
    uploadNoticeFor(user.accountId),
  ]);
  return <DocumentsManager agents={agents} uploadNotice={uploadNotice} />;
}
