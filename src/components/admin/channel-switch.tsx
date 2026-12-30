'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { CARD, SectionTitle } from '../ui/card';
import { HINT } from '../ui/field';
import { TOGGLE } from '../ui/toggle';
import { useSingleRun } from './use-single-run';

/** CR-036 (API-227; RULE-173): saved at once. It can be opened only when our app is registered at Microsoft. */
export function ChannelSwitch({
  open,
  registered,
  canChange,
}: {
  open: boolean;
  registered: boolean;
  canChange: boolean;
}) {
  const t = useTranslations('admin.settings');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [on, setOn] = useState(open);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, run] = useSingleRun();

  function change(teamsChannel: boolean) {
    void run(async () => {
      setMessage(null);
      const res = await api(locale, '/admin/settings', { method: 'PATCH', body: { teamsChannel } });
      if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
      setOn(teamsChannel);
      setMessage({ kind: 'success', text: t(teamsChannel ? 'teamsOn' : 'teamsOff') });
      router.refresh();
    });
  }

  return (
    <section
      className={`${CARD} max-w-2xl p-4 sm:p-5`}
      aria-labelledby={`${id}-title`}
      data-testid="teams-switch"
    >
      <SectionTitle id={`${id}-title`}>{t('teamsTitle')}</SectionTitle>
      <p className={`mt-2 ${HINT}`}>{t('teamsHelp')}</p>
      <label className="mt-4 flex items-center gap-3 font-medium">
        <input
          {...nonCredentialInputProps}
          type="checkbox"
          role="switch"
          checked={on}
          disabled={!canChange || busy || (!registered && !on)}
          onChange={(e) => change(e.target.checked)}
          className={TOGGLE}
        />
        {t('teamsSwitch')}
      </label>
      {registered ? null : <p className="mt-3 text-sm text-warn">{t('teamsMissing')}</p>}
      {canChange ? null : <p className={`mt-3 ${HINT}`}>{t('ownerOnly')}</p>}
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </section>
  );
}
