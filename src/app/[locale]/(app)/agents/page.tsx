import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { AgentList } from '@/components/agent-list';

/** US-007, US-143: the agents of the plan, and the choice (API-026, API-029). */
export default async function AgentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const c = container();
  // RULE-114: a member does not see an agent that was given to others; the owner and the admins see all of them.
  const agents = (await c.agents.list(user.accountId)).filter(
    (a) => user.role !== 'member' || a.availableToMe,
  );
  return <AgentList agents={agents} places={await c.agents.places(user.accountId)} />;
}
