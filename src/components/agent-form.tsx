'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import type { AgentView, ChatConnectionView } from './agent-types';
import { FormMessage } from './form-message';
import { ModelPicker, type ModelValue } from './model-picker';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { Button } from './ui/button';
import { useFormMessage } from './ui/toast';

/** US-010 (API-029; RULE-114): what an account sets for an agent: its model, and on or off. */
export function AgentForm({ agent, connections }: { agent: AgentView; connections: ChatConnectionView[] }) {
  const t = useTranslations('agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [model, setModel] = useState<ModelValue>(agent.model);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const enabled = new FormData(e.currentTarget).get('enabled') === 'on';
    setBusy(true);
    const res = await api<AgentView>(locale, `/agents/${agent.id}`, {
      method: 'PATCH',
      body: { model, ...(agent.isCoordinator ? {} : { enabled }) },
    });
    setBusy(false);
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setMessage({ kind: 'success', text: t('saved') });
    router.refresh();
  }

  return (
    <form {...nonCredentialFormProps} onSubmit={onSubmit} aria-labelledby="agent-form-title">
      <h2 id="agent-form-title" className="sr-only">
        {t('settings')}
      </h2>
      <fieldset>
        <legend className="text-sm font-medium">{t('model')}</legend>
        <p className="text-sm text-mute">{t('modelHint')}</p>
        <ModelPicker
          idPrefix="agent-model"
          connections={connections}
          value={model}
          onChange={setModel}
          noneLabel={t('defaultModel')}
        />
      </fieldset>

      {agent.isCoordinator ? (
        <p className="mt-4 text-sm text-mute">{t('coordinator')}</p>
      ) : (
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input {...nonCredentialInputProps} type="checkbox" name="enabled" defaultChecked={agent.enabled} />
          {t('enabledField')}
        </label>
      )}

      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      <Button type="submit" className="mt-6" loading={busy}>
        {t('saveDetails')}
      </Button>
    </form>
  );
}
