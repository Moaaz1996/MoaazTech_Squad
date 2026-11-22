import { setRequestLocale } from 'next-intl/server';

import { agentChoices } from '@/app/_server/knowledge-page';
import { currentUser } from '@/app/_server/session';
import { KbManager } from '@/components/kb-manager';

/** US-022, US-025, US-048: Knowledge Base, proposals and KB Trash. */
export default async function KnowledgePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  return <KbManager agents={await agentChoices(user.accountId)} />;
}
