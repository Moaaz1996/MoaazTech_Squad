'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { nonCredentialInputProps } from './form-fields';
import { CHECK } from './ui/field';
import type { KnowledgeAccessView } from './file-upload';
import type { KbAgentChoice } from './kb-manager';

/** A complete choice: all agents, or at least one chosen agent (RULE-017, RULE-076). */
export function accessComplete(value: KnowledgeAccessView): boolean {
  return value.scope === 'shared' || (value.agentIds?.length ?? 0) > 0;
}

/** The API body for an access (KnowledgeAccess; `agentIds` only for chosen agents). */
export function accessBody(value: KnowledgeAccessView): KnowledgeAccessView {
  return value.scope === 'shared' ? { scope: 'shared' } : { scope: 'agents', agentIds: value.agentIds ?? [] };
}

/**
 * The one agent-access picker (CR-009, US-059; owner decision 2026-12-04): used when adding a knowledge file,
 * when changing a file's agents, and for knowledge items not taken from a file. "All agents" or chosen agents
 * (at least one).
 */
export function AccessPicker({
  agents,
  value,
  onChange,
  legend,
  testId,
}: {
  agents: KbAgentChoice[];
  value: KnowledgeAccessView;
  onChange: (value: KnowledgeAccessView) => void;
  legend?: string;
  testId?: string;
}) {
  const t = useTranslations('access');
  const locale = useLocale() as Locale;
  const ids = useId();
  const chosen = value.agentIds ?? [];
  return (
    <fieldset className="mt-3" data-testid={testId}>
      <legend className="text-sm font-medium">{legend ?? t('legend')}</legend>
      <div className="mt-2 flex flex-wrap gap-4 text-sm">
        <label className="flex cursor-pointer items-center gap-2">
          <input
            {...nonCredentialInputProps}
            type="radio"
            name={`${ids}-scope`}
            value="shared"
            checked={value.scope === 'shared'}
            onChange={() => onChange({ scope: 'shared' })}
            className={CHECK}
          />{' '}
          {t('allAgents')}
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            {...nonCredentialInputProps}
            type="radio"
            name={`${ids}-scope`}
            value="agents"
            checked={value.scope === 'agents'}
            onChange={() => onChange({ scope: 'agents', agentIds: chosen })}
            className={CHECK}
          />{' '}
          {t('chosenAgents')}
        </label>
      </div>
      {value.scope === 'agents' ? (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t('agentsLabel')}>
          {agents
            .filter((a) => a.available !== false || chosen.includes(a.id))
            .map((a) => (
              <label
                key={a.id}
                className="flex cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-sm transition-colors duration-200 hover:border-accent has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent-ink"
              >
                <input
                  {...nonCredentialInputProps}
                  type="checkbox"
                  value={a.id}
                  className={CHECK}
                  checked={chosen.includes(a.id)}
                  onChange={(e) =>
                    onChange({
                      scope: 'agents',
                      agentIds: e.target.checked ? [...chosen, a.id] : chosen.filter((x) => x !== a.id),
                    })
                  }
                />{' '}
                {locale === 'ar' ? a.nameAr : a.nameEn}
              </label>
            ))}
        </div>
      ) : null}
      {value.scope === 'agents' && chosen.length === 0 ? (
        <p className="mt-2 text-xs font-medium text-warn">{t('chooseAgent')}</p>
      ) : null}
    </fieldset>
  );
}
