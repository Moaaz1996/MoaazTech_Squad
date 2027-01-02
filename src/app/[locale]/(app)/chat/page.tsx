import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage } from '@/app/_server/rows';
import { currentUser } from '@/app/_server/session';
import { ThreadList } from '@/components/thread-list';

/** US-011 / US-012: conversations, search, archive and Trash. */
export default async function ChatPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  setRequestLocale((await params).locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  // CR-011: the built-in agents' slugs give their avatar colours (design-system.md §2.4); CR-012 (FR-103): the
  // owner's chosen colour wins.
  const agents = await container().agents.list(user.accountId, { own: true });
  const colours = Object.fromEntries(
    agents.map((a) => [a.id, { slug: a.isBuiltin ? a.slug : null, colour: a.colour }]),
  );
  return <ThreadList agentColours={colours} rows={(await listPage('conversations', searchParams)).rows} />;
}
