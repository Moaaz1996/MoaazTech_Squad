'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { nonCredentialInputProps } from './form-fields';

export interface TransferTarget {
  id: string;
  name: string;
  enabled: boolean;
}

/**
 * US-009 / API-030: delete a custom agent after an inline confirmation. When it has Knowledge Base items only
 * it can see, the owner chooses: move them to the Trash (default) or give them to another agent (OQ-5).
 */
export function AgentDelete({
  agentId,
  name,
  privateKbItems,
  targets,
}: {
  agentId: string;
  name: string;
  privateKbItems: number;
  targets: TransferTarget[];
}) {
  const t = useTranslations('agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [choice, setChoice] = useState<'trash' | 'transfer'>('trash');
  const [target, setTarget] = useState(targets[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    const body =
      privateKbItems > 0 && choice === 'transfer'
        ? { kbItems: { transferTo: target } }
        : { kbItems: 'trash' };
    const res = await api(locale, `/agents/${agentId}`, { method: 'DELETE', body });
    setBusy(false);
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
          {privateKbItems > 0 ? (
            <fieldset className="mt-4" data-testid="delete-kb-choice">
              <legend className="text-sm font-medium">
                {t('deleteKbLegend', { name, count: privateKbItems })}
              </legend>
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input
                  {...nonCredentialInputProps}
                  type="radio"
                  name="kbItems"
                  value="trash"
                  checked={choice === 'trash'}
                  onChange={() => setChoice('trash')}
                />
                {t('deleteKbTrash')}
              </label>
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input
                  {...nonCredentialInputProps}
                  type="radio"
                  name="kbItems"
                  value="transfer"
                  checked={choice === 'transfer'}
                  onChange={() => setChoice('transfer')}
                  disabled={targets.length === 0}
                />
                {t('deleteKbTransfer')}
              </label>
              {choice === 'transfer' ? (
                <div className="mt-2 ps-6">
                  <label className="block text-sm" htmlFor="transfer-target">
                    {t('deleteKbTarget')}
                  </label>
                  <select
                    {...nonCredentialInputProps}
                    id="transfer-target"
                    className="mt-1 block w-full max-w-sm rounded-md border border-slate-300 px-3 py-2"
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  >
                    {targets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.enabled ? a.name : `${a.name} (${t('deleteKbDisabled')})`}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </fieldset>
          ) : null}
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void remove()}
              className="rounded-md bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800 disabled:opacity-60"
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
