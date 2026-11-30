'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { api } from './api-client';
import { charCount, MAX_INSTRUCTION_CHARS } from './agent-types';
import { FormMessage } from './form-message';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';

/** US-047: edit instructions and style; every save is a new version (API-032, RULE-047). */
export function InstructionsEditor({
  agentId,
  initialText,
  currentVersion,
}: {
  agentId: string;
  initialText: string;
  currentVersion: number;
}) {
  const t = useTranslations('agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [text, setText] = useState(initialText);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const count = charCount(text);
  const tooLong = count > MAX_INSTRUCTION_CHARS;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const res = await api<{ versionNo: number }>(locale, `/agents/${agentId}/instruction-versions`, {
      method: 'POST',
      body: { text },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    setBusy(false);
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.detail ?? res.problem.title });
    setMessage({ kind: 'success', text: t('versionSaved', { version: res.data.versionNo }) });
    router.refresh();
  }

  return (
    <form {...nonCredentialFormProps} onSubmit={onSubmit} aria-labelledby="instructions-title">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="instructions-title" className="text-xl font-semibold">
          {t('instructions')}
        </h2>
        <p className="text-sm text-slate-700">
          <span data-testid="current-version">{t('currentVersion', { version: currentVersion })}</span>
          {' · '}
          <Link href={`/agents/${agentId}/versions`} className="text-brand-700 underline">
            {t('history')}
          </Link>
        </p>
      </div>
      <p className="mt-1 text-sm text-slate-700">{t('instructionsHint')}</p>
      <label className="sr-only" htmlFor="instruction-text">
        {t('instructions')}
      </label>
      <textarea
        {...nonCredentialInputProps}
        id="instruction-text"
        name="text"
        className="mt-2 block w-full rounded-md border border-slate-300 px-3 py-2"
        dir="auto"
        rows={12}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-describedby="instruction-count"
        aria-invalid={tooLong}
      />
      <p
        id="instruction-count"
        aria-live="polite"
        className={tooLong ? 'mt-1 text-sm text-red-800' : 'mt-1 text-sm text-slate-700'}
      >
        {tooLong
          ? t('tooLong', { max: MAX_INSTRUCTION_CHARS })
          : t('charCount', { count, max: MAX_INSTRUCTION_CHARS })}
      </p>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      <button
        type="submit"
        disabled={busy || tooLong || text.trim().length === 0}
        className="mt-4 rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-60"
      >
        {t('saveInstructions')}
      </button>
    </form>
  );
}
