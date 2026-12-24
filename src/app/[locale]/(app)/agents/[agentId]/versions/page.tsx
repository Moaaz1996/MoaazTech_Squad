import { getTranslations, setRequestLocale } from 'next-intl/server';

import { agentOr404 } from '@/app/_server/agents-page';
import { container } from '@/app/_server/container';
import { currentAdmin } from '@/app/_server/session';
import { VersionHistory } from '@/components/version-history';
import { isLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { formatDateTime } from '@/lib/time/zones';
import { PAGE_TITLE } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';

/** US-047 / FR-050: instruction versions with differences and restore (API-031, API-033). */
export default async function AgentVersionsPage({
  params,
}: {
  params: Promise<{ locale: string; agentId: string }>;
}) {
  const { locale, agentId } = await params;
  setRequestLocale(locale);
  const user = await currentAdmin();
  if (!user || !isLocale(locale)) return null;
  const t = await getTranslations('agents');
  const c = container();
  const agent = await agentOr404(user.accountId, agentId);
  const [page, currentText, settings] = await Promise.all([
    c.agents.listVersions(user.accountId, agent.id, { limit: 50 }),
    c.agents.currentInstructions(user.accountId, agent.id),
    c.settings.get(user.accountId),
  ]);
  const formatted = Object.fromEntries(
    page.items.map((v) => [v.id, formatDateTime(new Date(v.createdAt), locale, settings.timeZone)]),
  );
  return (
    <>
      <Link href={`/agents/${agent.id}`} className={`inline-flex items-center gap-1 text-sm ${LINK}`}>
        {t('back')}
      </Link>
      <h1 className={`mt-2 ${PAGE_TITLE}`}>
        {t('versionsTitle', { name: locale === 'ar' ? agent.nameAr : agent.nameEn })}
      </h1>
      <VersionHistory
        agentId={agent.id}
        currentVersion={agent.currentInstructionVersion}
        currentText={currentText}
        initial={page.items}
        initialCursor={page.nextCursor}
        formatted={formatted}
      />
    </>
  );
}
