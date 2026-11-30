'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import {
  charCount,
  MAX_INSTRUCTION_CHARS,
  parseAliases,
  problemMessage,
  type AgentView,
  type ChatConnectionView,
} from './agent-types';
import { FormMessage } from './form-message';
import { ModelPicker, type ModelValue } from './model-picker';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';

const field = 'mt-1 block w-full max-w-md rounded-md border border-slate-300 px-3 py-2';

/** US-008 create (API-027) and US-009/US-010 edit (API-029): names, aliases, roles, model, enabled. */
export function AgentForm({
  agent,
  agents,
  connections,
}: {
  agent: AgentView | null;
  agents: AgentView[];
  connections: ChatConnectionView[];
}) {
  const t = useTranslations('agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [model, setModel] = useState<ModelValue>(agent?.model ?? null);
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const creating = agent === null;
  const tooLong = charCount(instructions) > MAX_INSTRUCTION_CHARS;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const details = {
      nameEn: String(form.get('nameEn')).trim(),
      nameAr: String(form.get('nameAr')).trim(),
      aliases: parseAliases(String(form.get('aliases'))),
      roleEn: String(form.get('roleEn')).trim(),
      roleAr: String(form.get('roleAr')).trim(),
    };
    const enabled = agent?.isCoordinator ? undefined : form.get('enabled') === 'on';
    setBusy(true);
    const res = creating
      ? await api<AgentView>(locale, '/agents', {
          method: 'POST',
          body: { ...details, instructions, enabled, ...(model ? { model } : {}) },
          headers: { 'Idempotency-Key': crypto.randomUUID() },
        })
      : await api<AgentView>(locale, `/agents/${agent.id}`, {
          method: 'PATCH',
          body: { ...details, model, ...(enabled === undefined ? {} : { enabled }) },
        });
    setBusy(false);
    if (!res.ok) {
      setMessage({
        kind: 'error',
        text: problemMessage(res.problem, locale, agents, (names) => t('nameTaken', { names })),
      });
      return;
    }
    if (creating) {
      router.push(`/${locale}/agents/${res.data.id}?created=1`);
      return;
    }
    setMessage({ kind: 'success', text: t('saved') });
    router.refresh();
  }

  return (
    <form {...nonCredentialFormProps} onSubmit={onSubmit} aria-labelledby="agent-form-title">
      <h2 id="agent-form-title" className="sr-only">
        {creating ? t('new') : t('saveDetails')}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-medium" htmlFor="nameEn">
            {t('nameEn')}
          </label>
          <input
            {...nonCredentialInputProps}
            id="nameEn"
            name="nameEn"
            className={field}
            dir="ltr"
            lang="en"
            maxLength={60}
            required
            defaultValue={agent?.nameEn}
          />
        </div>
        <div>
          <label className="block text-sm font-medium" htmlFor="nameAr">
            {t('nameAr')}
          </label>
          <input
            {...nonCredentialInputProps}
            id="nameAr"
            name="nameAr"
            className={field}
            dir="rtl"
            lang="ar"
            maxLength={60}
            required
            defaultValue={agent?.nameAr}
          />
        </div>
        <div>
          <label className="block text-sm font-medium" htmlFor="roleEn">
            {t('roleEn')}
          </label>
          <textarea
            {...nonCredentialInputProps}
            id="roleEn"
            name="roleEn"
            className={field}
            dir="ltr"
            lang="en"
            rows={2}
            maxLength={300}
            required
            defaultValue={agent?.roleEn}
          />
        </div>
        <div>
          <label className="block text-sm font-medium" htmlFor="roleAr">
            {t('roleAr')}
          </label>
          <textarea
            {...nonCredentialInputProps}
            id="roleAr"
            name="roleAr"
            className={field}
            dir="rtl"
            lang="ar"
            rows={2}
            maxLength={300}
            required
            defaultValue={agent?.roleAr}
          />
        </div>
      </div>

      <label className="mt-4 block text-sm font-medium" htmlFor="aliases">
        {t('aliases')}
      </label>
      <input
        {...nonCredentialInputProps}
        id="aliases"
        name="aliases"
        className={field}
        dir="auto"
        required
        aria-describedby="aliases-hint"
        defaultValue={agent?.aliases.map((a) => `@${a}`).join(' ')}
      />
      <p id="aliases-hint" className="mt-1 text-sm text-slate-700">
        {t('aliasesHint')}
      </p>

      {creating ? (
        <>
          <label className="mt-4 block text-sm font-medium" htmlFor="instructions">
            {t('instructions')}
          </label>
          <textarea
            {...nonCredentialInputProps}
            id="instructions"
            name="instructions"
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2"
            dir="auto"
            rows={8}
            required
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            aria-describedby="instructions-count"
            aria-invalid={tooLong}
          />
          <p
            id="instructions-count"
            className={tooLong ? 'mt-1 text-sm text-red-800' : 'mt-1 text-sm text-slate-700'}
          >
            {tooLong
              ? t('tooLong', { max: MAX_INSTRUCTION_CHARS })
              : t('charCount', { count: charCount(instructions), max: MAX_INSTRUCTION_CHARS })}
          </p>
        </>
      ) : null}

      <fieldset className="mt-4">
        <legend className="text-sm font-medium">{t('model')}</legend>
        <p className="text-sm text-slate-700">{t('modelHint')}</p>
        <ModelPicker
          idPrefix="agent-model"
          connections={connections}
          value={model}
          onChange={setModel}
          noneLabel={t('defaultModel')}
        />
      </fieldset>

      {agent?.isCoordinator ? (
        <p className="mt-4 text-sm text-slate-700">{t('coordinator')}</p>
      ) : (
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input
            {...nonCredentialInputProps}
            type="checkbox"
            name="enabled"
            defaultChecked={agent?.enabled ?? true}
          />
          {t('enabledField')}
        </label>
      )}

      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      <button
        type="submit"
        disabled={busy || tooLong}
        className="mt-6 rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-60"
      >
        {creating ? t('create') : t('saveDetails')}
      </button>
    </form>
  );
}
