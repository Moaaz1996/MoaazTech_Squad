'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { useIsAdmin } from './account-role';
import { api } from './api-client';
import { agentName, agentRole, type AgentView } from './agent-types';
import { FormMessage } from './form-message';
import { chipClasses } from './ui/chip';
import { Button, buttonClasses } from './ui/button';
import { CARD, PageHeader } from './ui/card';
import { Dialog } from './ui/dialog';
import { useFormMessage } from './ui/toast';
import { AgentAvatar } from './ui/agent-avatar';
import { Icon } from './ui/icons';

/**
 * US-007, US-143 (API-026, API-029; RULE-145, RULE-146): the agents of the plan. An owner or admin chooses up to the number
 * of the plan, for good; a chosen agent can be switched off and on. A member only sees them (RULE-107).
 */
export function AgentList({
  agents,
  places,
}: {
  agents: AgentView[];
  places: { chosen: number; limit: number };
}) {
  const isAdmin = useIsAdmin();
  const t = useTranslations('agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [asked, setAsked] = useState<AgentView | null>(null);
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const free = places.limit - places.chosen;
  const canChoose = isAdmin && agents.some((a) => !a.chosen);

  async function setEnabled(agent: AgentView, enabled: boolean, done: string) {
    setBusy(agent.id);
    const res = await api<AgentView>(locale, `/agents/${agent.id}`, { method: 'PATCH', body: { enabled } });
    setBusy(null);
    setAsked(null);
    setMessage(res.ok ? { kind: 'success', text: done } : { kind: 'error', text: res.problem.title });
    router.refresh();
  }

  return (
    <section aria-labelledby="agents-title">
      <PageHeader id="agents-title" title={t('title')} subtitle={t('intro')} />
      <p className={chipClasses('accent')} data-testid="chosen-count">
        {t('chosenCount', { count: places.chosen, max: places.limit })}
      </p>
      {canChoose ? (
        <p className="mt-2 max-w-prose text-sm text-mute">{free > 0 ? t('chooseHelp') : t('noPlaceLeft')}</p>
      ) : null}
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
                      {agent.enabled ? t('enabled') : agent.chosen ? t('disabled') : t('notChosen')}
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
              {isAdmin && agent.availability === 'chosen' ? (
                <p className="mt-2 flex">
                  <span className={chipClasses('warn')}>{t('onlyChosenMembers')}</span>
                </p>
              ) : null}
              {agent.isCoordinator ? (
                <p className="mt-2 text-xs text-mute">
                  {t(agent.chosen ? 'coordinator' : 'coordinatorNeeded')}
                </p>
              ) : null}
              {isAdmin ? (
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
                  {agent.chosen ? (
                    <Link
                      href={`/agents/${agent.id}`}
                      className={buttonClasses('secondary', 'sm')}
                      aria-label={`${t('settings')}: ${name}`}
                    >
                      <Icon name="settings" size={16} />
                      {t('settings')}
                    </Link>
                  ) : free > 0 ? (
                    <Button size="sm" onClick={() => setAsked(agent)}>
                      {t('choose')}
                      <span className="sr-only"> {name}</span>
                    </Button>
                  ) : null}
                  {agent.chosen && !agent.isCoordinator ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy === agent.id}
                      onClick={() => void setEnabled(agent, !agent.enabled, t('saved'))}
                    >
                      {agent.enabled ? t('disable') : t('enable')}
                      <span className="sr-only"> {name}</span>
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <Dialog
        open={asked !== null}
        onClose={() => setAsked(null)}
        title={asked ? t('chooseTitle', { name: agentName(asked, locale) }) : ''}
        description={t('chooseWarning', { left: free - 1 })}
        size="sm"
        testId="choose-agent-dialog"
        footer={
          <>
            <Button variant="secondary" disabled={busy !== null} onClick={() => setAsked(null)}>
              {t('cancel')}
            </Button>
            <Button
              loading={busy !== null}
              data-testid="choose-agent-confirm"
              onClick={() =>
                asked
                  ? void setEnabled(asked, true, t('chosenDone', { name: agentName(asked, locale) }))
                  : undefined
              }
            >
              {t('chooseConfirm')}
            </Button>
          </>
        }
      />
    </section>
  );
}
