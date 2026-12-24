'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { useIsAdmin } from './account-role';
import { api } from './api-client';
import { agentName, agentRole, problemMessage, type AgentView } from './agent-types';
import { FormMessage } from './form-message';
import { chipClasses } from './ui/chip';
import { buttonClasses } from './ui/button';
import { CARD, PageHeader } from './ui/card';
import { useFormMessage, usePendingDeletes } from './ui/toast';
import { AgentAvatar } from './ui/agent-avatar';
import { Icon } from './ui/icons';

/** US-007 / US-009: the team, with enable/disable (API-029) and links to edit; a member only sees it (RULE-107). */
export function AgentList({
  agents: allAgents,
  maxEnabled,
}: {
  agents: AgentView[];
  /** RULE-067: what the plan of the account allows. */
  maxEnabled: number;
}) {
  // CR-012 (ADR-021): an agent whose delete can still be undone is hidden at once.
  const pending = usePendingDeletes();
  const agents = allAgents.filter((a) => !pending.has(`agent:${a.id}`));
  const isAdmin = useIsAdmin();
  const t = useTranslations('agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const enabledCount = agents.filter((a) => a.enabled).length;

  async function toggle(agent: AgentView) {
    setBusy(agent.id);
    const res = await api<AgentView>(locale, `/agents/${agent.id}`, {
      method: 'PATCH',
      body: { enabled: !agent.enabled },
    });
    setBusy(null);
    if (!res.ok) {
      setMessage({
        kind: 'error',
        text: problemMessage(res.problem, locale, agents, (n) => t('nameTaken', { names: n })),
      });
      return;
    }
    setMessage({ kind: 'success', text: t('saved') });
    router.refresh();
  }

  return (
    <section aria-labelledby="agents-title">
      <PageHeader
        id="agents-title"
        title={t('title')}
        subtitle={t('intro')}
        action={
          isAdmin ? (
            <Link href="/agents/new" className={buttonClasses('primary')}>
              <Icon name="plus" size={18} />
              {t('new')}
            </Link>
          ) : undefined
        }
      />
      <p className={chipClasses('accent')} data-testid="enabled-count">
        {t('enabledCount', { count: enabledCount, max: maxEnabled })}
      </p>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="agent-list">
        {agents.map((agent) => {
          const name = agentName(agent, locale);
          return (
            <li
              key={agent.id}
              className={`${CARD} flex flex-col p-4 transition-shadow duration-200 hover:shadow-pop sm:p-5`}
              data-slug={agent.slug}
            >
              <div className="flex items-start gap-3">
                <AgentAvatar
                  agent={{
                    id: agent.id,
                    slug: agent.isBuiltin ? agent.slug : null,
                    colour: agent.colour,
                    name,
                  }}
                  size="md"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="text-[17px] leading-6 font-semibold">{name}</h2>
                    <span className={chipClasses(agent.enabled ? 'ok' : 'neutral')}>
                      {agent.enabled ? t('enabled') : t('disabled')}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-mute">{agentRole(agent, locale)}</p>
                </div>
              </div>
              <p className="mt-3 flex flex-wrap gap-1 text-sm" aria-label={t('aliases')}>
                {agent.aliases.map((alias) => (
                  <bdi key={alias} className={chipClasses('neutral')}>
                    @{alias}
                  </bdi>
                ))}
              </p>
              <p className="mt-2 text-xs text-mute">
                {agent.isBuiltin ? t('builtin') : t('custom')}
                {agent.isCoordinator ? ` · ${t('coordinator')}` : ''}
              </p>
              {isAdmin ? (
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                  <Link
                    href={`/agents/${agent.id}`}
                    className={buttonClasses('secondary', 'sm')}
                    aria-label={`${t('edit')}: ${name}`}
                  >
                    <Icon name="edit" size={16} />
                    {t('edit')}
                  </Link>
                  {agent.isCoordinator ? null : (
                    <button
                      type="button"
                      disabled={busy === agent.id}
                      onClick={() => void toggle(agent)}
                      className={`disabled:opacity-60 ${buttonClasses('secondary', 'sm')}`}
                    >
                      {agent.enabled ? t('disable') : t('enable')}
                      <span className="sr-only"> {name}</span>
                    </button>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
