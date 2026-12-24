import { getTranslations, setRequestLocale } from 'next-intl/server';

import { agentOr404, chatConnections } from '@/app/_server/agents-page';
import { container } from '@/app/_server/container';
import { currentAdmin } from '@/app/_server/session';
import { AgentColourPicker } from '@/components/agent-colour-picker';
import { AgentDelete } from '@/components/agent-delete';
import { AgentForm } from '@/components/agent-form';
import { FormMessage } from '@/components/form-message';
import { InstructionsEditor } from '@/components/instructions-editor';
import { Link } from '@/lib/i18n/navigation';
import { DISCLAIMERS } from '@/modules/agents';
import { PAGE_TITLE } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';

/** US-009, US-010, US-047: agent details, model, instructions and its protected baseline. */
export default async function AgentPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; agentId: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const { locale, agentId } = await params;
  setRequestLocale(locale);
  const user = await currentAdmin();
  if (!user) return null;
  const t = await getTranslations('agents');
  const c = container();
  const agent = await agentOr404(user.accountId, agentId);
  const [agents, connections, instructions, privateKbItems] = await Promise.all([
    c.agents.list(user.accountId),
    chatConnections(user.accountId),
    c.agents.currentInstructions(user.accountId, agent.id),
    agent.isBuiltin ? 0 : c.agents.privateKbItemCount(user.accountId, agent.id),
  ]);
  const name = locale === 'ar' ? agent.nameAr : agent.nameEn;
  const created = (await searchParams).created === '1';

  return (
    <>
      <Link href="/agents" className={`inline-flex items-center gap-1 text-sm ${LINK}`}>
        {t('backToList')}
      </Link>
      <h1 className={`mt-2 ${PAGE_TITLE}`}>{name}</h1>
      <p className="text-sm text-mute">{agent.isBuiltin ? t('builtin') : t('custom')}</p>
      {created ? <FormMessage kind="success">{t('created')}</FormMessage> : null}

      {/* CR-012 (FR-103, design-system.md §8.4): the agent's colour, saved at once. */}
      <div className="mt-6">
        <AgentColourPicker
          agent={{ id: agent.id, slug: agent.isBuiltin ? agent.slug : null, name, colour: agent.colour }}
        />
      </div>

      <div className="mt-6">
        <AgentForm agent={agent} agents={agents} connections={connections} />
      </div>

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

      <div className="mt-10">
        <InstructionsEditor
          agentId={agent.id}
          initialText={instructions}
          currentVersion={agent.currentInstructionVersion}
        />
      </div>

      {agent.isBuiltin ? null : (
        <AgentDelete
          agentId={agent.id}
          name={name}
          privateKbItems={privateKbItems}
          targets={agents
            .filter((a) => a.id !== agent.id)
            .map((a) => ({ id: a.id, name: locale === 'ar' ? a.nameAr : a.nameEn, enabled: a.enabled }))}
        />
      )}
    </>
  );
}
