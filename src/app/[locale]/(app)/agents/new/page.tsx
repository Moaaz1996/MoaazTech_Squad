import { getTranslations, setRequestLocale } from 'next-intl/server';

import { chatConnections } from '@/app/_server/agents-page';
import { container } from '@/app/_server/container';
import { currentAdmin } from '@/app/_server/session';
import { AgentForm } from '@/components/agent-form';
import { Link } from '@/lib/i18n/navigation';
import { PAGE_TITLE } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';

/** US-008: add a new agent by configuration (API-027). */
export default async function NewAgentPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentAdmin();
  if (!user) return null;
  const t = await getTranslations('agents');
  const [agents, connections] = await Promise.all([
    container().agents.list(user.accountId),
    chatConnections(user.accountId),
  ]);
  return (
    <>
      <Link href="/agents" className={`inline-flex items-center gap-1 text-sm ${LINK}`}>
        {t('backToList')}
      </Link>
      <h1 className={`mt-2 mb-6 ${PAGE_TITLE}`}>{t('new')}</h1>
      <AgentForm agent={null} agents={agents} connections={connections} />
    </>
  );
}
