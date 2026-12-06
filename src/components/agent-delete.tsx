'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { nonCredentialInputProps } from './form-fields';
import { buttonClasses } from './ui/button';
import { INPUT_INLINE } from './ui/field';
import { useUndo } from './ui/toast';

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
  const undo = useUndo();

  function remove() {
    const body =
      privateKbItems > 0 && choice === 'transfer'
        ? { kbItems: { transferTo: target } }
        : { kbItems: 'trash' };
    setBusy(true);
    // CR-012 (RULE-079, ADR-021): the agent is hidden from the list at once; API-030 (with the choice made here) is
    // sent only when the Undo toast closes, or at once with keep-alive when the owner opens another page or leaves.
    // Undo sends nothing. A failed send deletes nothing: the agent shows again with an error message.
    undo({
      text: t('deleted'),
      pendingKey: `agent:${agentId}`,
      stayOn: '/agents',
      focusId: 'agents-title',
      onUndo: () => router.refresh(),
      commit: async (keepalive) => {
        const res = await api(locale, `/agents/${agentId}`, { method: 'DELETE', body, keepalive });
        if (!keepalive) router.refresh();
        return res.ok || res.status === 404 || (res.problem.detail ?? res.problem.title);
      },
    });
    router.push(`/${locale}/agents`);
  }

  return (
    <div className="mt-8 border-t border-line pt-6">
      {confirming ? (
        <div role="group" aria-labelledby="delete-confirm-text">
          <p id="delete-confirm-text" className="text-sm text-ink">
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
                    className={`mt-1 block w-full max-w-sm ${INPUT_INLINE}`}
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
              onClick={remove}
              className={`${buttonClasses('danger-solid')} disabled:opacity-60`}
            >
              {t('delete')}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={buttonClasses('secondary')}>
              {t('back')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="rounded-control border border-err px-4 py-2 font-semibold text-err hover:bg-err-bg"
        >
          {t('delete')}
        </button>
      )}
    </div>
  );
}
