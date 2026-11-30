'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import type { ChatConnectionView } from './agent-types';
import { FormMessage } from './form-message';
import { ModelPicker, type ModelValue } from './model-picker';
import { nonCredentialFormProps } from './form-fields';

/** US-010 / RULE-053: the light model for simple internal jobs (API-010 `lightModel`). */
export function LightModelForm({
  connections,
  initial,
}: {
  connections: ChatConnectionView[];
  initial: ModelValue;
}) {
  const t = useTranslations('agents');
  const locale = useLocale() as Locale;
  const [value, setValue] = useState<ModelValue>(initial);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const res = await api(locale, '/settings', { method: 'PATCH', body: { lightModel: value } });
    setMessage(res.ok ? { kind: 'success', text: t('saved') } : { kind: 'error', text: res.problem.title });
  }

  return (
    <form
      {...nonCredentialFormProps}
      onSubmit={onSubmit}
      className="mt-10"
      aria-labelledby="light-model-title"
    >
      <h2 id="light-model-title" className="text-xl font-semibold">
        {t('lightModelTitle')}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-slate-700">{t('lightModelIntro')}</p>
      <div className="mt-3">
        <ModelPicker
          idPrefix="light-model"
          connections={connections}
          value={value}
          onChange={setValue}
          noneLabel={t('lightModelNone')}
        />
      </div>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      {connections.length > 0 ? (
        <button
          type="submit"
          className="mt-4 rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600"
        >
          {t('lightModelSave')}
        </button>
      ) : null}
    </form>
  );
}
