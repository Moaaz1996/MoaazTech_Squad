import { useLocale, useTranslations } from 'next-intl';

import type { Locale } from '@/lib/i18n/config';

import type { KnowledgeAccessView } from './file-upload';
import type { KbAgentChoice } from './kb-agent';
import { AgentChip, chipClasses } from './ui/chip';

/** What a list needs to colour an agent: the built-in slug and the owner's choice (CR-012). */
export type AgentColourMap = Record<string, { slug: string | null; colour: string | null }>;

export interface ThreadAgentView {
  /** Null: an agent that was deleted (EC-376). */
  agentId: string | null;
  name: string;
}

const MAX = 4;

/** CR-042 (RULE-187): a label with colour and name for each agent of a conversation. */
export function AgentLabels({ agents, colours }: { agents: ThreadAgentView[]; colours: AgentColourMap }) {
  const t = useTranslations('chat');
  const locale = useLocale();
  if (agents.length === 0) return null;
  const nameOf = (a: ThreadAgentView) => (a.agentId === null ? t('formerAgent') : a.name);
  const rest = agents
    .slice(MAX)
    .map(nameOf)
    .join(locale === 'ar' ? '، ' : ', ');
  return (
    <span className="flex flex-wrap gap-1.5" data-testid="agent-labels">
      <span className="sr-only">{t('agentsLabel')}</span>
      {agents.slice(0, MAX).map((a) => (
        <AgentChip
          key={a.agentId ?? 'former'}
          agent={{ id: a.agentId, ...(a.agentId ? colours[a.agentId] : {}) }}
        >
          {nameOf(a)}
        </AgentChip>
      ))}
      {rest ? (
        <span className={chipClasses('neutral')} title={rest}>
          <bdi aria-hidden="true">+{agents.length - MAX}</bdi>
          <span className="sr-only">{rest}</span>
        </span>
      ) : null}
    </span>
  );
}

/** CR-045 (RULE-196): who may use a file or an item of knowledge: a label for each agent, or "All agents". */
export function AccessLabels({
  access,
  agents,
  testId,
}: {
  access: KnowledgeAccessView | undefined;
  agents: KbAgentChoice[];
  testId: string;
}) {
  const t = useTranslations('access');
  const locale = useLocale() as Locale;
  const chosen = agents.filter((a) => access?.agentIds?.includes(a.id));
  const shared = !access || access.scope === 'shared';
  return (
    <span data-testid={testId}>
      {shared || chosen.length === 0 ? (
        <span className={chipClasses(shared ? 'accent' : 'warn')}>
          {t(shared ? 'allAgents' : 'needsAgents')}
        </span>
      ) : (
        <AgentLabels
          agents={chosen.map((a) => ({ agentId: a.id, name: locale === 'ar' ? a.nameAr : a.nameEn }))}
          colours={Object.fromEntries(
            chosen.map((a) => [a.id, { slug: a.slug ?? null, colour: a.colour ?? null }]),
          )}
        />
      )}
    </span>
  );
}
