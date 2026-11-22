import { setRequestLocale } from 'next-intl/server';

import { ThreadList } from '@/components/thread-list';

/** US-011 / US-012: conversations, search, archive and Trash. */
export default async function ChatPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  return <ThreadList />;
}
