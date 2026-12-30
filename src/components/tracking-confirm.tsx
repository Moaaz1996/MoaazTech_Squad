'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import type { TrackingRequest } from '@/lib/tracking-request';

import { api } from './api-client';
import type { ChatAgent } from './chat-types';
import { TrackingFields, draftReady, draftToBody, type TrackingDraft } from './tracking-form';
import { buttonClasses } from './ui/button';

/** The agent a "@name track …" request is addressed to (names and aliases, like the mention parser). */
export function agentForMentions(agents: ChatAgent[], mentions: string[]): string {
  const norm = (s: string) => s.toLowerCase().replaceAll('_', ' ').trim();
  for (const m of mentions.map(norm)) {
    const hit = agents.find(
      (a) => a.enabled && [a.nameEn, a.nameAr, ...a.aliases].some((n) => norm(n) === m),
    );
    if (hit) return hit.id;
  }
  return '';
}

/**
 * Confirmation card before a tracking task is created from chat (FR-028, PQ-3, RULE-032, RULE-069): the
 * interpretation of "@Legal track SAMA news every Monday" with every field editable; nothing is created until
 * the owner presses Create (API-064). No agent or model creates the task.
 */
export function TrackingConfirm({
  request,
  agents,
  onSaved,
  onCancel,
  extraAction,
}: {
  request: TrackingRequest;
  agents: ChatAgent[];
  onSaved: () => void;
  onCancel: () => void;
  extraAction?: { label: string; run: () => void };
}) {
  const t = useTranslations('tracking');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [timeZone, setTimeZone] = useState('');
  const [linked, setLinked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<TrackingDraft>({
    agentId: agentForMentions(agents, request.mentions),
    topic: request.topic,
    frequency: request.frequency,
    weekdays: request.weekdays,
    monthDay: request.monthDay ?? 1,
    localTime: request.localTime,
    email: false,
    telegram: false,
    teams: false,
  });

  useEffect(() => {
    void api<{ timeZone: string }>(locale, '/settings').then((res) => {
      if (res.ok) setTimeZone(res.data.timeZone);
    });
    // TD-041: Telegram can be chosen once a Telegram account is linked (API-097).
    void api<{ status: string; channel: string }[]>(locale, '/channels').then((res) => {
      if (res.ok) setLinked(res.data.filter((l) => l.status === 'active').map((l) => l.channel));
    });
  }, [locale]);

  async function save() {
    setSaving(true);
    setError(null);
    const res = await api(locale, '/scheduled-tasks', {
      method: 'POST',
      body: draftToBody(draft),
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    setSaving(false);
    if (res.ok) onSaved();
    else setError(res.problem.errors?.[0]?.message ?? res.problem.title);
  }

  return (
    <section
      aria-labelledby={`${ids}-title`}
      className="relative mt-3 animate-card-in overflow-hidden rounded-card border border-accent/40 bg-surface p-4 ps-5 shadow-card before:absolute before:inset-y-0 before:start-0 before:w-1 before:bg-brand-gradient"
      data-testid="tracking-confirm"
    >
      <h3 id={`${ids}-title`} className="font-semibold">
        {t('confirmTitle')}
      </h3>
      <p className="mb-3 text-sm text-mute">{t('confirmHint')}</p>
      {request.timeGuessed ? (
        <p className="mb-2 text-sm text-warn" data-testid="tracking-time-guessed">
          {t('timeGuessed')}
        </p>
      ) : null}
      {draft.agentId === '' ? <p className="mb-2 text-sm text-warn">{t('noAgent')}</p> : null}
      <TrackingFields
        draft={draft}
        onChange={setDraft}
        agents={agents.map((a) => ({ id: a.id, nameEn: a.nameEn, nameAr: a.nameAr, enabled: a.enabled }))}
        timeZone={timeZone}
        telegramLinked={linked.includes('telegram')}
        teamsLinked={linked.includes('teams')}
      />
      {error ? (
        <p role="alert" className="mt-2 text-sm text-err">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !draftReady(draft)}
          className={`disabled:opacity-60 ${buttonClasses('primary')}`}
          data-testid="tracking-save"
        >
          {t('confirmSave')}
        </button>
        {extraAction ? (
          <button type="button" onClick={extraAction.run} className={buttonClasses('secondary')}>
            {extraAction.label}
          </button>
        ) : null}
        <button type="button" onClick={onCancel} className={buttonClasses('secondary')}>
          {t('cancel')}
        </button>
      </div>
    </section>
  );
}
