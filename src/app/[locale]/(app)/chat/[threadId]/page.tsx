import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { uploadNoticeFor } from '@/app/_server/knowledge-page';
import { currentUser } from '@/app/_server/session';
import { ThreadViewScreen } from '@/components/thread-view';
import { isAppError } from '@/lib/errors';
import type { Locale } from '@/lib/i18n/config';
import { threadIdSchema } from '@/modules/chat';

/** US-013..017: one conversation with live replies. */
export default async function ThreadPage({
  params,
}: {
  params: Promise<{ locale: string; threadId: string }>;
}) {
  const { locale, threadId } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  if (!threadIdSchema.safeParse(threadId).success) notFound();
  const c = container();
  const data = await Promise.all([
    c.chat.getThread(user.accountId, threadId, locale as Locale),
    c.chat.listMessages(user.accountId, threadId, { limit: 100 }, locale as Locale),
    c.agents.list(user.accountId, { own: true }),
    uploadNoticeFor(user.accountId),
    c.agents.skills(),
  ]).catch((error: unknown) => {
    if (isAppError(error) && error.code === 'NOT_FOUND') notFound();
    throw error;
  });
  const [thread, messages, agents, uploadNotice, skills] = data;
  if (thread.status === 'trashed') notFound();
  return (
    <ThreadViewScreen
      key={thread.id}
      initialThread={thread}
      initialMessages={messages}
      uploadNotice={uploadNotice}
      skills={skills}
      agents={agents.map((a) => ({
        id: a.id,
        nameEn: a.nameEn,
        nameAr: a.nameAr,
        roleEn: a.roleEn,
        roleAr: a.roleAr,
        aliases: a.aliases,
        enabled: a.enabled && a.availableToMe,
        slug: a.isBuiltin ? a.slug : null,
        colour: a.colour,
      }))}
    />
  );
}
