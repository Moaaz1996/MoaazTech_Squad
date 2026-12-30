import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';

import { cloudFilesFor } from '@/app/_server/apps';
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
  searchParams,
}: {
  params: Promise<{ locale: string; threadId: string }>;
  searchParams: Promise<{ with?: string | string[]; app?: string | string[]; files?: string | string[] }>;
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
    cloudFilesFor(user.accountId, await searchParams),
  ]).catch((error: unknown) => {
    if (isAppError(error) && error.code === 'NOT_FOUND') notFound();
    throw error;
  });
  const [thread, messages, agents, uploadNotice, skills, cloud] = data;
  if (thread.status === 'trashed') notFound();
  // CR-034 (FR-191): an expert chosen on Home is called in the first message of a new conversation.
  const asked = messages.items.length === 0 ? (await searchParams).with : undefined;
  const called = agents.find((a) => a.id === asked && a.enabled && a.availableToMe);
  return (
    <ThreadViewScreen
      key={thread.id}
      initialThread={thread}
      initialMessages={messages}
      uploadNotice={uploadNotice}
      skills={skills}
      cloud={cloud}
      initialText={called ? `@${locale === 'ar' ? called.nameAr : called.nameEn} ` : undefined}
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
