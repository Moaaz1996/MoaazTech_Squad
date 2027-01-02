import { setRequestLocale } from 'next-intl/server';

import { agentChoices } from '@/app/_server/knowledge-page';
import { listPage } from '@/app/_server/rows';
import { currentUser } from '@/app/_server/session';
import { KnowledgeSuggestions } from '@/components/knowledge-suggestions';

/** Knowledge → Suggestions (US-022, US-025; RULE-016, RULE-020): what waits for the owner's decision. */
export default async function KnowledgeSuggestionsPage({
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
  const [agents, { rows }] = await Promise.all([agentChoices(), listPage('suggestions', searchParams)]);
  return <KnowledgeSuggestions agents={agents} rows={rows} />;
}
