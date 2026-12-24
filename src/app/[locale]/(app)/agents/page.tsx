import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { AgentList } from '@/components/agent-list';

/** US-007, US-009: the agent team (API-026, API-029). */
export default async function AgentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const c = container();
  const [agents, limits] = await Promise.all([c.agents.list(user.accountId), c.accounts.limits()]);
  return <AgentList agents={agents} maxEnabled={limits.agents} />;
}
