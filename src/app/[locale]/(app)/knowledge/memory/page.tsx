import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage } from '@/app/_server/rows';
import { currentUser } from '@/app/_server/session';
import { MemoryManager } from '@/components/memory-manager';

/** Knowledge → Agent memory (US-162; RULE-165): only what the agents remember about this person. */
export default async function AgentMemoryPage({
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
  const [initial, { rows }] = await Promise.all([
    container().memory.list(user.accountId),
    listPage('memory', searchParams),
  ]);
  return <MemoryManager initial={initial} rows={rows} />;
}
