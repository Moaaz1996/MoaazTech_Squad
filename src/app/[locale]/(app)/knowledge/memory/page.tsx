import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { MemoryManager } from '@/components/memory-manager';

/** Knowledge → Agent memory (US-162; RULE-165): only what the agents remember about this person. */
export default async function AgentMemoryPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  return <MemoryManager initial={await container().memory.list(user.accountId)} />;
}
