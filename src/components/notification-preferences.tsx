'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { buttonClasses } from './ui/button';
import { SECTION_TITLE } from './ui/card';
import { Table } from './ui/table';
import { useFormMessage } from './ui/toast';
import { TOGGLE } from './ui/toggle';

const TYPES = ['reminder', 'daily_report', 'scheduled_report', 'system_alert'] as const;
const EXTERNAL = ['email', 'telegram', 'teams'] as const;
/** DEF-018: checkbox names never contain "email", so browsers never take them for an e-mail address field. */
const fieldName = (type: string, channel: (typeof EXTERNAL)[number]) =>
  `${type}:${channel === 'email' ? 'inbox' : channel}`;

export interface PreferenceItem {
  type: (typeof TYPES)[number];
  channel: 'in_app' | 'email' | 'telegram' | 'teams';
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
  teamsLinked,
  teamsOffered,
  emailVerified,
}: {
  initial: PreferenceItem[];
  telegramLinked: boolean;
  teamsLinked: boolean;
  /** CR-036: customers can link Teams now; otherwise it is not shown. */
  teamsOffered: boolean;
  emailVerified: boolean;
}) {
  const t = useTranslations('notifications');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const [busy, setBusy] = useState(false);
  const on = new Set(initial.filter((i) => i.enabled).map((i) => `${i.type}:${i.channel}`));

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const items: PreferenceItem[] = TYPES.flatMap((type) => [
      { type, channel: 'in_app' as const, enabled: true },
      ...EXTERNAL.filter((c) => c !== 'teams' || teamsOffered).map((channel) => ({
        type,
        channel,
        enabled: form.get(fieldName(type, channel)) === 'on',
      })),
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
      <h2 id="prefs-title" className={SECTION_TITLE}>
        {t('prefsTitle')}
      </h2>
      <p className="mt-2 max-w-prose text-sm text-mute">{t('prefsIntro')}</p>
      {!emailVerified ? <p className="mt-2 text-sm text-warn">{t('emailNotVerified')}</p> : null}
      <div className="mt-4">
        <Table
          caption={t('prefsTitle')}
          captionHidden
          rowHeader
          rows={[...TYPES]}
          rowKey={(type) => type}
          testId="notification-preferences"
          maxHeight="max-h-none"
          columns={[
            { key: 'type', header: t('typeColumn'), cell: (type) => t(`type_${type}`) },
            {
              key: 'in_app',
              header: t('channel_in_app'),
              cell: () => <span className="text-mute">{t('alwaysOn')}</span>,
            },
            ...EXTERNAL.filter((c) => c !== 'teams' || teamsOffered).map((channel) => ({
              key: channel,
              header: t(`channel_${channel}`),
              cell: (type: (typeof TYPES)[number]) => {
                const disabled =
                  (channel === 'telegram' && !telegramLinked) || (channel === 'teams' && !teamsLinked);
                return (
                  <input
                    {...nonCredentialInputProps}
                    type="checkbox"
                    role="switch"
                    name={fieldName(type, channel)}
                    defaultChecked={on.has(`${type}:${channel}`) && !disabled}
                    disabled={disabled}
                    aria-label={`${t(`type_${type}`)} · ${t(`channel_${channel}`)}`}
                    className={`${TOGGLE} align-middle`}
                  />
                );
              },
            })),
          ]}
        />
      </div>
      {!telegramLinked ? <p className="mt-2 text-sm text-mute">{t('telegramNotLinked')}</p> : null}
      {teamsOffered && !teamsLinked ? <p className="mt-2 text-sm text-mute">{t('teamsNotLinked')}</p> : null}
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      <button
        type="submit"
        disabled={busy}
        className={`mt-4 disabled:opacity-60 ${buttonClasses('primary')}`}
      >
        {t('prefsSave')}
      </button>
    </form>
  );
}
