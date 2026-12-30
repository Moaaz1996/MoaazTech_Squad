'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type CSSProperties } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { useRouter } from '@/lib/i18n/navigation';

import { api } from './api-client';
import type { ThreadView } from './chat-types';
import { FormMessage } from './form-message';
import { AgentAvatar, type AgentIdentity } from './ui/agent-avatar';
import { Button } from './ui/button';
import { Icon } from './ui/icons';
import { LogoMark } from './ui/logo';

export type HomeAgent = AgentIdentity & { id: string; role: string };

/** More than this do not fit on the ring; the others are in the chat, after @. */
const ON_RING = 8;

/** CR-034 (US-170, FR-191): the start of a conversation. The experts circle the logo; a press on one opens a conversation with them. */
export function HomeSquad({ greeting, agents }: { greeting: string; agents: HomeAgent[] }) {
  const t = useTranslations('home');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start(agentId = '') {
    if (opening !== null) return;
    setOpening(agentId);
    setError(null);
    const res = await api<ThreadView>(locale, '/threads', {
      method: 'POST',
      body: {},
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    }).catch(() => null);
    if (res?.ok) return router.push(`/chat/${res.data.id}${agentId ? `?with=${agentId}` : ''}`);
    setError(res?.problem.title ?? t('failed'));
    setOpening(null);
  }

  const ring = agents.slice(0, ON_RING);
  // The turning ring is wider than it looks: clipped at the sides, so that a phone does not scroll sideways.
  return (
    <section
      aria-labelledby="home-title"
      className="-mx-2 flex flex-col overflow-x-clip px-2 items-center gap-8 lg:flex-row lg:gap-12"
    >
      <div className="min-w-0 flex-1 max-lg:text-center">
        <p className="text-lg font-medium text-mute" dir="auto">
          {greeting}
        </p>
        <h1
          id="home-title"
          className="mt-1 font-display text-3xl leading-10 font-bold text-balance sm:text-[44px] sm:leading-[54px]"
        >
          {t('title')}
        </h1>
        <Button
          className="mt-6 min-h-12 px-6"
          loading={opening === ''}
          disabled={opening !== null}
          onClick={() => void start()}
        >
          <Icon name="plus" size={18} />
          {t('start')}
        </Button>
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      </div>
      {ring.length > 0 ? (
        <div
          className="orbit"
          role="group"
          aria-label={t('squad')}
          data-testid="home-orbit"
          data-crowded={ring.length > 5 || undefined}
        >
          <span aria-hidden="true" className="orbit-ring" />
          <span aria-hidden="true" className="orbit-ring" />
          <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
            <LogoMark size={84} />
          </span>
          <div className="orbit-turn">
            {ring.map((agent, i) => (
              <div
                key={agent.id}
                className="orbit-stop"
                style={{ '--angle': `${(360 / ring.length) * i}deg` } as CSSProperties}
              >
                <div className="orbit-face">
                  <button
                    type="button"
                    title={`${agent.name} · ${agent.role}`}
                    aria-busy={opening === agent.id || undefined}
                    disabled={opening !== null}
                    onClick={() => void start(agent.id)}
                    className="group flex w-20 flex-col items-center gap-1 rounded-control"
                  >
                    <AgentAvatar
                      agent={agent}
                      size="lg"
                      className="shadow-pop transition-[scale] duration-300 ease-spring group-hover:scale-115"
                    />
                    <span className="sr-only">{t('startWith', { name: agent.name })}</span>
                    <span
                      aria-hidden="true"
                      className="max-w-full truncate text-[11px] max-sm:in-data-crowded:hidden font-semibold text-mute group-hover:text-ink"
                    >
                      {agent.name}
                    </span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
