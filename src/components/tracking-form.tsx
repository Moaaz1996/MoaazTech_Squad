'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { MAX_MONTH_DAY, scheduleProblem, type Frequency } from '@/lib/time/schedule';
import { nonCredentialInputProps } from './form-fields';

/** Agents a tracking task can belong to (enabled ones, RULE-068). */
export interface TrackingAgent {
  id: string;
  nameEn: string;
  nameAr: string;
  enabled: boolean;
}

export interface TrackingDraft {
  agentId: string;
  topic: string;
  frequency: Frequency;
  weekdays: number[];
  monthDay: number;
  localTime: string;
  email: boolean;
  telegram: boolean;
  teams: boolean;
}

/** API-064 body from the form (RULE-026). */
export function draftToBody(d: TrackingDraft) {
  return {
    agentId: d.agentId,
    topic: d.topic.trim(),
    frequency: d.frequency,
    localTime: d.localTime,
    ...(d.frequency === 'weekly' ? { weekdays: [...d.weekdays].sort((a, b) => a - b) } : {}),
    ...(d.frequency === 'monthly' ? { monthDay: d.monthDay } : {}),
    channels: [
      'in_app',
      ...(d.email ? ['email'] : []),
      ...(d.telegram ? ['telegram'] : []),
      ...(d.teams ? ['teams'] : []),
    ],
  };
}

export function draftReady(d: TrackingDraft): boolean {
  return (
    d.agentId !== '' &&
    d.topic.trim() !== '' &&
    scheduleProblem({
      frequency: d.frequency,
      localTime: d.localTime,
      weekdays: d.weekdays,
      monthDay: d.frequency === 'monthly' ? d.monthDay : null,
    }) === null
  );
}

/** Fields of a tracking task: agent, topic, schedule (daily, weekly days, monthly day 1–28), time, channels. */
export function TrackingFields({
  draft,
  onChange,
  agents,
  timeZone,
  telegramLinked,
  teamsLinked,
}: {
  draft: TrackingDraft;
  onChange: (next: TrackingDraft) => void;
  agents: TrackingAgent[];
  timeZone: string;
  telegramLinked: boolean;
  teamsLinked: boolean;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale() as Locale;
  const ids = useId();
  const set = (patch: Partial<TrackingDraft>) => onChange({ ...draft, ...patch });
  const input =
    'mt-1 block w-full rounded-control border-[1.5px] border-line bg-bg text-ink placeholder:text-mute transition-[border-color] duration-200 hover:border-accent/60 focus:border-accent px-3 py-2';

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label htmlFor={`${ids}-agent`} className="block text-sm font-medium">
          {t('agent')}
        </label>
        <select
          {...nonCredentialInputProps}
          id={`${ids}-agent`}
          value={draft.agentId}
          onChange={(e) => set({ agentId: e.target.value })}
          className={input}
          data-testid="tracking-agent"
        >
          <option value="">—</option>
          {agents
            .filter((a) => a.enabled)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {locale === 'ar' ? a.nameAr : a.nameEn}
              </option>
            ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${ids}-topic`} className="block text-sm font-medium">
          {t('topic')}
        </label>
        <input
          {...nonCredentialInputProps}
          id={`${ids}-topic`}
          value={draft.topic}
          maxLength={300}
          dir="auto"
          onChange={(e) => set({ topic: e.target.value })}
          className={input}
          data-testid="tracking-topic"
        />
      </div>
      <div>
        <label htmlFor={`${ids}-freq`} className="block text-sm font-medium">
          {t('frequency')}
        </label>
        <select
          {...nonCredentialInputProps}
          id={`${ids}-freq`}
          value={draft.frequency}
          onChange={(e) => set({ frequency: e.target.value as Frequency })}
          className={input}
          data-testid="tracking-frequency"
        >
          {(['daily', 'weekly', 'monthly'] as const).map((f) => (
            <option key={f} value={f}>
              {t(`freq_${f}`)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${ids}-time`} className="block text-sm font-medium">
          {t('time')}
        </label>
        <input
          {...nonCredentialInputProps}
          id={`${ids}-time`}
          type="time"
          value={draft.localTime}
          onChange={(e) => set({ localTime: e.target.value })}
          aria-describedby={`${ids}-time-hint`}
          className={input}
          data-testid="tracking-time"
        />
        <p id={`${ids}-time-hint`} className="mt-1 text-xs text-mute">
          {t('timeHint', { zone: timeZone })}
        </p>
      </div>
      {draft.frequency === 'weekly' ? (
        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-medium">{t('weekdays')}</legend>
          <div className="mt-1 flex flex-wrap gap-3 text-sm">
            {[0, 1, 2, 3, 4, 5, 6].map((d) => (
              <label key={d} className="flex items-center gap-1">
                <input
                  {...nonCredentialInputProps}
                  type="checkbox"
                  checked={draft.weekdays.includes(d)}
                  onChange={(e) =>
                    set({
                      weekdays: e.target.checked
                        ? [...draft.weekdays, d]
                        : draft.weekdays.filter((x) => x !== d),
                    })
                  }
                />
                {t(`day_${d}`)}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {draft.frequency === 'monthly' ? (
        <div>
          <label htmlFor={`${ids}-day`} className="block text-sm font-medium">
            {t('monthDay')}
          </label>
          <input
            {...nonCredentialInputProps}
            id={`${ids}-day`}
            type="number"
            min={1}
            max={MAX_MONTH_DAY}
            value={draft.monthDay}
            onChange={(e) => set({ monthDay: Number(e.target.value) })}
            className={input}
            data-testid="tracking-month-day"
          />
        </div>
      ) : null}
      <fieldset className="sm:col-span-2">
        <legend className="text-sm font-medium">{t('channels')}</legend>
        <div className="mt-1 flex flex-wrap gap-3 text-sm">
          <span>{t('inAppAlways')}</span>
          <label className="flex items-center gap-1">
            <input
              {...nonCredentialInputProps}
              type="checkbox"
              checked={draft.email}
              onChange={(e) => set({ email: e.target.checked })}
            />
            {t('email')}
          </label>
          <label className="flex items-center gap-1">
            <input
              {...nonCredentialInputProps}
              type="checkbox"
              checked={draft.telegram}
              disabled={!telegramLinked}
              onChange={(e) => set({ telegram: e.target.checked })}
            />
            {t('telegram')}
          </label>
          {teamsLinked ? (
            <label className="flex items-center gap-1">
              <input
                {...nonCredentialInputProps}
                type="checkbox"
                checked={draft.teams}
                onChange={(e) => set({ teams: e.target.checked })}
              />
              {t('teams')}
            </label>
          ) : null}
        </div>
      </fieldset>
    </div>
  );
}
