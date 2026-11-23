import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { MeetingDetail } from '@/components/meeting-screens';
import { isAppError } from '@/lib/errors';
import { meetingIdSchema } from '@/modules/meetings';

/** US-036 / US-037: transcript, summary and the MoM draft (API-088..091). */
export default async function MeetingPage({
  params,
}: {
  params: Promise<{ locale: string; meetingId: string }>;
}) {
  const { locale, meetingId } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null;
  if (!meetingIdSchema.safeParse(meetingId).success) notFound();
  const c = container();
  const [meeting, settings] = await Promise.all([
    c.meetings.get(user.accountId, meetingId).catch((error: unknown) => {
      if (isAppError(error) && error.code === 'NOT_FOUND') notFound();
      throw error;
    }),
    c.settings.get(user.accountId),
  ]);
  return <MeetingDetail key={meeting.id} initial={meeting} timeZone={settings.timeZone} />;
}
