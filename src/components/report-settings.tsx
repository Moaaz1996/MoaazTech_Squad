'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { buttonClasses } from './ui/button';
import { CARD, SECTION_TITLE } from './ui/card';
import { INPUT_INLINE, SELECT_INLINE } from './ui/field';

export interface ReportSettingsView {
  enabled: boolean;
  time: string;
  language: 'ar' | 'en';
  channels: ('in_app' | 'email' | 'telegram' | 'teams')[];
  timeZone: string;
  telegramLinked: boolean;
  teamsLinked: boolean;
}

type Msg = { kind: 'error' | 'success'; text: string } | null;

/** FR-027: report time, on/off and channels (API-010 `dailyReport`; kept in step with the preferences). */
export function ReportSettingsForm({ initial }: { initial: ReportSettingsView }) {
  const t = useTranslations('reports');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [message, setMessage] = useState<Msg>(null);

  return (
    <form
      {...nonCredentialFormProps}
      className={`${CARD} max-w-xl p-4 sm:p-5`}
      aria-labelledby={`${ids}-settings`}
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        // DEF-018: the e-mail channel box is named "inbox" so browsers never take it for an e-mail address field.
        const channels = [
          'in_app',
          ...(['email', 'telegram', 'teams'] as const).filter(
            (c) => form.get(c === 'email' ? 'inbox' : c) === 'on',
          ),
        ];
        const res = await api(locale, '/settings', {
          method: 'PATCH',
          body: {
            reportLanguage: form.get('language') === 'ar' ? 'ar' : 'en',
            dailyReport: { enabled: form.get('enabled') === 'on', time: String(form.get('time')), channels },
          },
        });
        setMessage(
          res.ok ? { kind: 'success', text: t('saved') } : { kind: 'error', text: res.problem.title },
        );
      }}
      data-testid="report-settings"
    >
      <h2 id={`${ids}-settings`} className={SECTION_TITLE}>
        {t('settingsTitle')}
      </h2>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input {...nonCredentialInputProps} type="checkbox" name="enabled" defaultChecked={initial.enabled} />{' '}
        {t('enabled')}
      </label>
      <label htmlFor={`${ids}-time`} className="mt-3 block text-sm font-medium">
        {t('time')}
      </label>
      <input
        {...nonCredentialInputProps}
        id={`${ids}-time`}
        name="time"
        type="time"
        required
        defaultValue={initial.time}
        aria-describedby={`${ids}-time-hint`}
        className={`mt-1 ${INPUT_INLINE}`}
      />
      <p id={`${ids}-time-hint`} className="mt-1 text-xs text-mute">
        {t('timeHint', { zone: initial.timeZone })}
      </p>
      <label htmlFor={`${ids}-language`} className="mt-3 block text-sm font-medium">
        {t('language')}
      </label>
      <select
        {...nonCredentialInputProps}
        id={`${ids}-language`}
        name="language"
        defaultValue={initial.language}
        aria-describedby={`${ids}-language-hint`}
        className={`mt-1 ${SELECT_INLINE}`}
      >
        <option value="ar" lang="ar">
          العربية
        </option>
        <option value="en" lang="en">
          English
        </option>
      </select>
      <p id={`${ids}-language-hint`} className="mt-1 text-xs text-mute">
        {t('languageHint')}
      </p>
      <fieldset className="mt-3">
        <legend className="text-sm font-medium">{t('channels')}</legend>
        <p className="mt-1 text-sm">{t('inAppAlways')}</p>
        <label className="mt-1 flex items-center gap-2 text-sm">
          <input
            {...nonCredentialInputProps}
            type="checkbox"
            name="inbox"
            defaultChecked={initial.channels.includes('email')}
          />{' '}
          {t('email')}
        </label>
        <label className="mt-1 flex items-center gap-2 text-sm">
          <input
            {...nonCredentialInputProps}
            type="checkbox"
            name="telegram"
            disabled={!initial.telegramLinked}
            defaultChecked={initial.channels.includes('telegram')}
            aria-describedby={initial.telegramLinked ? undefined : `${ids}-tg`}
          />{' '}
          {t('telegram')}
        </label>
        {initial.telegramLinked ? null : (
          <p id={`${ids}-tg`} className="text-xs text-mute">
            {t('telegramNotLinked')}
          </p>
        )}
        {initial.teamsLinked ? (
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input
              {...nonCredentialInputProps}
              type="checkbox"
              name="teams"
              defaultChecked={initial.channels.includes('teams')}
            />{' '}
            {t('teams')}
          </label>
        ) : null}
      </fieldset>
      <button type="submit" className={`mt-4 ${buttonClasses('primary')}`}>
        {t('saveSettings')}
      </button>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </form>
  );
}
