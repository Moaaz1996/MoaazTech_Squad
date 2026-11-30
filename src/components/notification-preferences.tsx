'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';

const TYPES = ['reminder', 'daily_report', 'scheduled_report', 'system_alert'] as const;
const EXTERNAL = ['email', 'telegram'] as const;
/** DEF-018: checkbox names never contain "email", so browsers never take them for an e-mail address field. */
const fieldName = (type: string, channel: (typeof EXTERNAL)[number]) =>
  `${type}:${channel === 'email' ? 'inbox' : channel}`;

export interface PreferenceItem {
  type: (typeof TYPES)[number];
  channel: 'in_app' | 'email' | 'telegram';
  enabled: boolean;
}

/**
 * US-039 (API-011/012, RULE-038): channels per notification type. In-app is always on and has no control
 * (TC-126); Telegram can be chosen once a Telegram account is linked (slice 8). E-mail goes only to the
 * verified address (RULE-046).
 */
export function NotificationPreferencesForm({
  initial,
  telegramLinked,
  emailVerified,
}: {
  initial: PreferenceItem[];
  telegramLinked: boolean;
  emailVerified: boolean;
}) {
  const t = useTranslations('notifications');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const on = new Set(initial.filter((i) => i.enabled).map((i) => `${i.type}:${i.channel}`));

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const items: PreferenceItem[] = TYPES.flatMap((type) => [
      { type, channel: 'in_app' as const, enabled: true },
      ...EXTERNAL.map((channel) => ({ type, channel, enabled: form.get(fieldName(type, channel)) === 'on' })),
    ]);
    setBusy(true);
    const res = await api(locale, '/settings/notification-preferences', { method: 'PUT', body: { items } });
    setBusy(false);
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setMessage({ kind: 'success', text: t('prefsSaved') });
    router.refresh(); // the daily report channels in the general settings follow
  }

  return (
    <form {...nonCredentialFormProps} onSubmit={onSubmit} className="mt-10" aria-labelledby="prefs-title">
      <h2 id="prefs-title" className="text-xl font-bold">
        {t('prefsTitle')}
      </h2>
      <p className="mt-2 max-w-prose text-sm text-slate-700">{t('prefsIntro')}</p>
      {!emailVerified ? <p className="mt-2 text-sm text-amber-900">{t('emailNotVerified')}</p> : null}
      <div className="mt-4 overflow-x-auto">
        <table className="min-w-full text-sm">
          <caption className="sr-only">{t('prefsTitle')}</caption>
          <thead>
            <tr className="text-start">
              <th scope="col" className="py-2 pe-4 text-start">
                {t('typeColumn')}
              </th>
              <th scope="col" className="px-2 py-2 text-start">
                {t('channel_in_app')}
              </th>
              {EXTERNAL.map((channel) => (
                <th key={channel} scope="col" className="px-2 py-2 text-start">
                  {t(`channel_${channel}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TYPES.map((type) => (
              <tr key={type} className="border-t border-slate-200">
                <th scope="row" className="py-2 pe-4 text-start font-medium">
                  {t(`type_${type}`)}
                </th>
                <td className="px-2 py-2 text-slate-700">{t('alwaysOn')}</td>
                {EXTERNAL.map((channel) => {
                  const disabled = channel === 'telegram' && !telegramLinked;
                  return (
                    <td key={channel} className="px-2 py-2">
                      <input
                        {...nonCredentialInputProps}
                        type="checkbox"
                        name={fieldName(type, channel)}
                        defaultChecked={on.has(`${type}:${channel}`) && !disabled}
                        disabled={disabled}
                        aria-label={`${t(`type_${type}`)} · ${t(`channel_${channel}`)}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!telegramLinked ? <p className="mt-2 text-sm text-slate-700">{t('telegramNotLinked')}</p> : null}
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      <button
        type="submit"
        disabled={busy}
        className="mt-4 rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-60"
      >
        {t('prefsSave')}
      </button>
    </form>
  );
}
