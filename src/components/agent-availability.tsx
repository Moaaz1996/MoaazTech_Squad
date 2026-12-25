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

/** US-154 (API-162; RULE-114): the whole team may use this agent, or only the members ticked here. */
export function AgentAvailability({
  agentId,
  mode: savedMode,
  memberIds,
  members,
}: {
  agentId: string;
  mode: 'all' | 'chosen';
  memberIds: string[];
  members: { userId: string; name: string }[];
}) {
  const t = useTranslations('agents.availability');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [mode, setMode] = useState(savedMode);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set(memberIds));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const ids = members.filter((m) => chosen.has(m.userId)).map((m) => m.userId);
    if (mode === 'chosen' && ids.length === 0) return setMessage({ kind: 'error', text: t('needOne') });
    setBusy(true);
    setMessage(null);
    const res = await api(locale, `/account/agents/${agentId}/availability`, {
      method: 'PUT',
      body: mode === 'all' ? { mode } : { mode, memberIds: ids },
    });
    setBusy(false);
    setMessage(res.ok ? { kind: 'success', text: t('saved') } : { kind: 'error', text: res.problem.title });
    router.refresh();
  }

  function toggle(userId: string, on: boolean) {
    const next = new Set(chosen);
    if (on) next.add(userId);
    else next.delete(userId);
    setChosen(next);
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={`mt-6 ${CARD} p-4 sm:p-5`}
      data-testid="agent-availability"
    >
      <SectionTitle id={`${id}-title`}>{t('title')}</SectionTitle>
      <p className={HINT}>{t('help')}</p>
      <form {...nonCredentialFormProps} onSubmit={(e) => void onSubmit(e)} className="mt-3">
        <div role="radiogroup" aria-labelledby={`${id}-title`} className="grid gap-2">
          {(['all', 'chosen'] as const).map((value) => (
            <label key={value} className="flex min-h-11 items-center gap-2">
              <input
                {...nonCredentialInputProps}
                type="radio"
                name={`${id}-mode`}
                value={value}
                checked={mode === value}
                onChange={() => setMode(value)}
              />
              {t(value)}
            </label>
          ))}
        </div>
        {mode === 'chosen' ? (
          <fieldset className="mt-2 border-s-2 border-line ps-4">
            <legend className="sr-only">{t('chosen')}</legend>
            {members.map((m) => (
              <label key={m.userId} className="flex min-h-11 items-center gap-2">
                <input
                  {...nonCredentialInputProps}
                  type="checkbox"
                  checked={chosen.has(m.userId)}
                  onChange={(e) => toggle(m.userId, e.target.checked)}
                />
                <bdi className="break-all">{m.name}</bdi>
              </label>
            ))}
          </fieldset>
        ) : null}
        {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
        <Button type="submit" className="mt-4" loading={busy}>
          {t('save')}
        </Button>
      </form>
    </section>
  );
}
