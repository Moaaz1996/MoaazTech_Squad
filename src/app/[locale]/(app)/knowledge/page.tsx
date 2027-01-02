import { setRequestLocale } from 'next-intl/server';

import { cloudFilesFor } from '@/app/_server/apps';
import { knowledgePage, lostKey, uploadNoticeFor } from '@/app/_server/knowledge-page';
import { listPage } from '@/app/_server/rows';
import { currentUser } from '@/app/_server/session';
import { KnowledgeFiles } from '@/components/knowledge-files';
import { LostKnowledge } from '@/components/knowledge-sharing';

/** Knowledge → Files (US-058, US-059, US-060; US-187; FR-095..FR-097, FR-212): knowledge files and their agents. */
export default async function KnowledgeFilesPage({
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
  const [{ agents, team, lost }, uploadNotice, cloud] = await Promise.all([
    knowledgePage(user.userId),
    uploadNoticeFor(user.accountId),
    cloudFilesFor(user.accountId, await searchParams),
  ]);
  const list = await listPage('files', searchParams);
  return (
    <>
      <LostKnowledge lost={lost} agents={agents} />
      <KnowledgeFiles
        key={lostKey(lost)}
        agents={agents}
        team={team}
        uploadNotice={uploadNotice}
        cloud={cloud}
        page={list.page}
        rows={list.rows}
      />
    </>
  );
}
