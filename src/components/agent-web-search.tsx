'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { Button } from './ui/button';
import { CARD, SectionTitle } from './ui/card';
import { HINT } from './ui/field';
import { useFormMessage } from './ui/toast';

const MODES = ['auto', 'provider', 'platform', 'off'] as const;
type Mode = (typeof MODES)[number];

/** US-125 (API-211; RULE-131): how this agent searches the web, and which search it uses now. */
export function AgentWebSearch({
  agentId,
  mode: savedMode,
  effective,
  providerSupported,
}: {
  agentId: string;
  mode: Mode;
  effective: 'provider' | 'platform' | 'off';
  providerSupported: boolean;
}) {
  const t = useTranslations('agents.webSearch');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [mode, setMode] = useState<Mode>(savedMode);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const res = await api(locale, `/account/agents/${agentId}/web-search`, { method: 'PUT', body: { mode } });
    setBusy(false);
    setMessage(res.ok ? { kind: 'success', text: t('saved') } : { kind: 'error', text: res.problem.title });
    router.refresh();
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={`mt-6 ${CARD} p-4 sm:p-5`}
      data-testid="agent-web-search"
    >
      <SectionTitle id={`${id}-title`}>{t('title')}</SectionTitle>
      <p className={HINT}>{t('help')}</p>
      <p className="mt-2 text-sm font-medium" data-testid="agent-web-search-now">
        {savedMode === 'provider' && !providerSupported ? t('fallback') : t(`now_${effective}`)}
      </p>
      <form {...nonCredentialFormProps} onSubmit={(e) => void onSubmit(e)} className="mt-3">
        <div role="radiogroup" aria-labelledby={`${id}-title`} className="grid gap-2">
          {MODES.map((value) => {
            const unavailable = value === 'provider' && !providerSupported;
            return (
              <div key={value}>
                <label className="flex min-h-11 items-center gap-2">
                  <input
                    {...nonCredentialInputProps}
                    type="radio"
                    name={`${id}-mode`}
                    value={value}
                    checked={mode === value}
                    disabled={unavailable && savedMode !== value}
                    aria-describedby={`${id}-${value}`}
                    onChange={() => setMode(value)}
                  />
                  {t(value)}
                </label>
                <p id={`${id}-${value}`} className="ps-6 text-sm text-mute">
                  {unavailable ? t('providerNo') : t(`${value}Help`)}
                </p>
              </div>
            );
          })}
        </div>
        {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
        <Button type="submit" className="mt-4" loading={busy}>
          {t('save')}
        </Button>
      </form>
    </section>
  );
}
