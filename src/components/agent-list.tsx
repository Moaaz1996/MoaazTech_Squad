'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { api } from './api-client';
import { agentName, agentRole, MAX_ENABLED_AGENTS, problemMessage, type AgentView } from './agent-types';
import { FormMessage } from './form-message';

/** US-007 / US-009: the team, with enable/disable (API-029) and links to edit. */
export function AgentList({ agents }: { agents: AgentView[] }) {
  const t = useTranslations('agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="agents-title" className="text-2xl font-bold">
          {t('title')}
        </h1>
        <Link
          href="/agents/new"
          className="rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600"
        >
          {t('new')}
        </Link>
      </div>
      <p className="mt-2 max-w-prose text-slate-700">{t('intro')}</p>
      <p className="mt-2 text-sm font-medium" data-testid="enabled-count">
        {t('enabledCount', { count: enabledCount, max: MAX_ENABLED_AGENTS })}
      </p>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      <ul className="mt-6 grid gap-4 sm:grid-cols-2" data-testid="agent-list">
        {agents.map((agent) => {
          const name = agentName(agent, locale);
          return (
            <li
              key={agent.id}
              className="rounded-lg border border-slate-200 bg-white p-4"
              data-slug={agent.slug}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="text-lg font-semibold">{name}</h2>
                <span
                  className={
                    agent.enabled
                      ? 'rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-900'
                      : 'rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-800'
                  }
                >
                  {agent.enabled ? t('enabled') : t('disabled')}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-700">{agentRole(agent, locale)}</p>
              <p className="mt-2 flex flex-wrap gap-1 text-sm" aria-label={t('aliases')}>
                {agent.aliases.map((alias) => (
                  <bdi key={alias} className="rounded bg-slate-100 px-1.5 py-0.5">
                    @{alias}
                  </bdi>
                ))}
              </p>
              <p className="mt-2 text-xs text-slate-600">
                {agent.isBuiltin ? t('builtin') : t('custom')}
                {agent.isCoordinator ? ` · ${t('coordinator')}` : ''}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <Link
                  href={`/agents/${agent.id}`}
                  className="text-sm font-medium text-brand-700 underline"
                  aria-label={`${t('edit')}: ${name}`}
                >
                  {t('edit')}
                </Link>
                {agent.isCoordinator ? null : (
                  <button
                    type="button"
                    disabled={busy === agent.id}
                    onClick={() => void toggle(agent)}
                    className="rounded-md border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50 disabled:opacity-60"
                  >
                    {agent.enabled ? t('disable') : t('enable')}
                    <span className="sr-only"> {name}</span>
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
