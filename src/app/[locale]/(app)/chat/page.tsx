import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { ThreadList } from '@/components/thread-list';

/** US-011 / US-012: conversations, search, archive and Trash. */
export default async function ChatPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  // CR-011: the built-in agents' slugs give their avatar colours (design-system.md §2.4).
  const agents = await container().agents.list(user.accountId);
  const slugs = Object.fromEntries(agents.filter((a) => a.isBuiltin).map((a) => [a.id, a.slug]));
  return <ThreadList agentSlugs={slugs} />;
}
