import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { agentOr404, chatConnections } from '@/app/_server/agents-page';
import { container } from '@/app/_server/container';
import { currentAdmin } from '@/app/_server/session';
import { AgentAvailability } from '@/components/agent-availability';
import { AgentColourPicker } from '@/components/agent-colour-picker';
import { AgentForm } from '@/components/agent-form';
import { AgentWebSearch } from '@/components/agent-web-search';
import { toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { DISCLAIMERS } from '@/modules/agents';
import { PAGE_TITLE } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';

/** US-010, US-047: the account's settings of an agent (model, colour, on or off) and its protected baseline (RULE-114). */
export default async function AgentPage({
  params,
}: {
  params: Promise<{ locale: string; agentId: string }>;
}) {
  const { locale, agentId } = await params;
  setRequestLocale(locale);
  const user = await currentAdmin();
  if (!user) return null;
  const t = await getTranslations('agents');
  const c = container();
  const agent = await agentOr404(user.accountId, agentId);
  if (!agent.chosen) redirect(`/${locale}/agents`); // the choice is made on the list (RULE-146)
  const [connections, webSearch] = await Promise.all([
    chatConnections(user.accountId),
    c.agents.webSearch(user.accountId, agentId),
  ]);
  // US-154 (API-161): only a team has members to choose from.
  const { accounts } = await c.accounts.mine(user.userId, toLocale(locale));
  const team =
    accounts.find((a) => a.accountId === user.accountId)?.type === 'organization'
      ? { members: (await c.members.list(user)).items, ...(await c.agents.availability(agentId)) }
      : null;
  const name = locale === 'ar' ? agent.nameAr : agent.nameEn;

  return (
    <>
      <Link href="/agents" className={`inline-flex items-center gap-1 text-sm ${LINK}`}>
        {t('backToList')}
      </Link>
      <h1 className={`mt-2 ${PAGE_TITLE}`}>{name}</h1>
      <p className="mt-1 max-w-prose text-sm text-mute">{locale === 'ar' ? agent.roleAr : agent.roleEn}</p>

      {/* CR-012 (FR-103, design-system.md §8.4): the agent's colour, saved at once. */}
      <div className="mt-6">
        <AgentColourPicker
          agent={{ id: agent.id, slug: agent.isBuiltin ? agent.slug : null, name, colour: agent.colour }}
        />
      </div>

      <div className="mt-6">
        <AgentForm agent={agent} connections={connections} />
      </div>

      {/* A new model can change what is possible, so the choices start again from what is saved. */}
      <AgentWebSearch key={`${webSearch.mode}:${webSearch.providerSupported}`} {...webSearch} />

      {team ? (
        <AgentAvailability
          agentId={agent.id}
          mode={team.mode}
          memberIds={team.memberIds}
          members={team.members.map((m) => ({ userId: m.userId, name: m.displayName ?? m.email }))}
        />
      ) : null}

      <section
        className="mt-10 rounded-card border border-line bg-surface shadow-card p-4"
        aria-labelledby="baseline-title"
      >
        <h2 id="baseline-title" className="text-xl font-semibold">
          {t('baselineTitle')}
        </h2>
        <p className="mt-1 text-sm text-mute">{t('baselineIntro')}</p>
        <ul className="mt-3 list-disc ps-6 text-sm" data-testid="baseline-list">
          {c.agents.baselineOf(agent).map((key) => (
            <li key={key}>{t(`baseline_${key}`)}</li>
          ))}
        </ul>
        {agent.disclaimer ? (
          <p className="mt-3 text-sm">
            <span className="font-medium">{t('disclaimerLabel')}:</span>{' '}
            <q data-testid="disclaimer-text">
              {DISCLAIMERS[agent.disclaimer][locale === 'ar' ? 'ar' : 'en']}
            </q>
          </p>
        ) : null}
      </section>
    </>
  );
}
