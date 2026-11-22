'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';

/** US-009 / API-030: delete a custom agent after an inline confirmation. */
export function AgentDelete({ agentId, name }: { agentId: string; name: string }) {
  const t = useTranslations('agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    const res = await api(locale, `/agents/${agentId}`, { method: 'DELETE' });
    if (!res.ok) return setError(res.problem.detail ?? res.problem.title);
    router.push(`/${locale}/agents`);
    router.refresh();
  }

  return (
    <div className="mt-8 border-t border-slate-200 pt-6">
      {confirming ? (
        <div role="group" aria-labelledby="delete-confirm-text">
          <p id="delete-confirm-text" className="text-sm text-slate-800">
            {t('deleteConfirm', { name })}
          </p>
          <div className="mt-3 flex gap-3">
            <button
              type="button"
              onClick={() => void remove()}
              className="rounded-md bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800"
            >
              {t('delete')}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="rounded-md border border-slate-300 px-4 py-2"
            >
              {t('back')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="rounded-md border border-red-700 px-4 py-2 font-semibold text-red-800 hover:bg-red-50"
        >
          {t('delete')}
        </button>
      )}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </div>
  );
}
