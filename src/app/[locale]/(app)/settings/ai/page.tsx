import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { processorsFor } from '@/app/_server/processors';
import { currentUser } from '@/app/_server/session';
import { AiConnectionsManager } from '@/components/ai-connections-manager';
import { isLocale } from '@/lib/i18n/config';
import { PROVIDER_INFO } from '@/modules/privacy';

/** US-002, US-003, US-005: AI connections, transfer notices, processors. */
export default async function AiSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user || !isLocale(locale)) return null; // the layout redirects signed-out visitors
  const c = container();
  const [connections, acks, processors] = await Promise.all([
    c.ai.list(user.accountId),
    c.notices.list(user.accountId),
    processorsFor(user.accountId, locale),
  ]);
  const version = c.notices.currentNoticeVersion;
  return (
    <AiConnectionsManager
      noticeVersion={version}
      providers={PROVIDER_INFO}
      connections={connections}
      acknowledged={acks.filter((a) => a.noticeVersion === version).map((a) => a.provider)}
      processors={processors}
    />
  );
}
