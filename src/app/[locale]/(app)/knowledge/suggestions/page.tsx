import { setRequestLocale } from 'next-intl/server';

import { agentChoices } from '@/app/_server/knowledge-page';
import { currentAdmin } from '@/app/_server/session';
import { KbManager } from '@/components/kb-manager';

/** Knowledge → Suggestions (US-022, US-025; RULE-016, RULE-020): what waits for the owner's decision. */
export default async function KnowledgeSuggestionsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentAdmin();
  if (!user) return null; // the layout redirects signed-out visitors
  return <KbManager agents={await agentChoices(user.accountId)} tab="suggestions" />;
}
