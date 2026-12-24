'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { useIsAdmin } from './account-role';
import { api } from './api-client';
import { FormMessage } from './form-message';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { buttonClasses } from './ui/button';
import { useFormMessage } from './ui/toast';

interface SettingsView {
  uiLanguage: Locale;
  timeZone: string;
  dailyReport: { enabled: boolean; time: string; channels: string[] };
}

const field = 'mt-1 block w-full max-w-sm rounded-control border border-line px-3 py-2';

/** US-050 / US-052 general settings (API-010). CR-020 C2b: a member changes only the own language and time zone. */
export function SettingsForm({
  initial,
  zones,
  now,
}: {
  initial: SettingsView;
  zones: string[];
  now: string;
}) {
  const t = useTranslations('settings');
  const isAdmin = useIsAdmin();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const uiLanguage = String(form.get('uiLanguage')) as Locale;
    setBusy(true);
    const res = await api(locale, '/settings', {
      method: 'PATCH',
      body: {
        uiLanguage,
        timeZone: String(form.get('timeZone')),
        ...(isAdmin
          ? {
              dailyReport: {
                enabled: form.get('reportEnabled') === 'on',
                time: String(form.get('reportTime')),
                channels: initial.dailyReport.channels,
              },
            }
          : {}),
      },
    });
    setBusy(false);
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    if (uiLanguage !== locale) return router.push(`/${uiLanguage}/settings`);
    setMessage({ kind: 'success', text: t('saved') });
    router.refresh(); // re-render times in the new zone
  }

  return (
    <form {...nonCredentialFormProps} onSubmit={onSubmit} className="mt-8">
      <label className="block text-sm font-medium" htmlFor="uiLanguage">
        {t('language')}
      </label>
      <select
        {...nonCredentialInputProps}
        id="uiLanguage"
        name="uiLanguage"
        defaultValue={initial.uiLanguage}
        className={field}
      >
        <option value="ar" lang="ar">
          العربية
        </option>
        <option value="en" lang="en">
          English
        </option>
      </select>

      <label className="mt-4 block text-sm font-medium" htmlFor="timeZone">
        {t('timeZone')}
      </label>
      <select
        {...nonCredentialInputProps}
        id="timeZone"
        name="timeZone"
        defaultValue={initial.timeZone}
        className={field}
        dir="ltr"
      >
        {zones.map((zone) => (
          <option key={zone} value={zone}>
            {zone}
          </option>
        ))}
      </select>
      <p className="mt-2 text-sm text-mute">
        {t('nowInZone')}: <bdi data-testid="now-in-zone">{now}</bdi>
      </p>

      {isAdmin ? (
        <>
          <label className="mt-4 block text-sm font-medium" htmlFor="reportTime">
            {t('reportTime')}
          </label>
          <input
            {...nonCredentialInputProps}
            id="reportTime"
            name="reportTime"
            type="time"
            defaultValue={initial.dailyReport.time}
            className={field}
            dir="ltr"
            required
          />
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              {...nonCredentialInputProps}
              type="checkbox"
              name="reportEnabled"
              defaultChecked={initial.dailyReport.enabled}
            />
            {t('reportEnabled')}
          </label>
        </>
      ) : null}

      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      <button
        type="submit"
        disabled={busy}
        className={`mt-6 disabled:opacity-60 ${buttonClasses('primary')}`}
      >
        {t('save')}
      </button>
    </form>
  );
}
