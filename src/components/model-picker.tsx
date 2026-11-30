'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import type { ChatConnectionView } from './agent-types';
import { nonCredentialInputProps } from './form-fields';

interface ModelInfo {
  id: string;
  name: string;
}

export type ModelValue = { connectionId: string; modelId: string } | null;

const field = 'mt-1 block w-full max-w-md rounded-md border border-slate-300 px-3 py-2';

/** US-010: choose a connection, then a model from its list (API-021). Empty connection = default. */
export function ModelPicker({
  idPrefix,
  connections,
  value,
  onChange,
  noneLabel,
}: {
  idPrefix: string;
  connections: ChatConnectionView[];
  value: ModelValue;
  onChange: (value: ModelValue) => void;
  noneLabel: string;
}) {
  const t = useTranslations('agents');
  const locale = useLocale() as Locale;
  const [connectionId, setConnectionId] = useState(value?.connectionId ?? '');
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!connectionId) return;
    let cancelled = false;
    void api<ModelInfo[]>(locale, `/ai/models?connectionId=${encodeURIComponent(connectionId)}`).then(
      (res) => {
        if (cancelled) return;
        if (res.ok) {
          setModels(res.data);
          setError(null);
        } else {
          setModels([]);
          setError(res.problem.title);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [connectionId, locale]);

  if (connections.length === 0) return <p className="mt-1 text-sm text-slate-700">{t('noChatConnection')}</p>;

  const selectedModel = value?.connectionId === connectionId ? value.modelId : '';
  const options = models ?? [];
  const withCurrent =
    selectedModel && !options.some((m) => m.id === selectedModel)
      ? [{ id: selectedModel, name: selectedModel }, ...options]
      : options;

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <div>
        <label className="block text-sm" htmlFor={`${idPrefix}-connection`}>
          {t('connection')}
        </label>
        <select
          {...nonCredentialInputProps}
          id={`${idPrefix}-connection`}
          className={field}
          value={connectionId}
          onChange={(e) => {
            const next = e.target.value;
            setConnectionId(next);
            setModels(null);
            if (!next) onChange(null);
          }}
        >
          <option value="">{noneLabel}</option>
          {connections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label || c.provider} ({c.role})
            </option>
          ))}
        </select>
      </div>
      {connectionId ? (
        <div>
          <label className="block text-sm" htmlFor={`${idPrefix}-model`}>
            {t('chooseModel')}
          </label>
          <select
            {...nonCredentialInputProps}
            id={`${idPrefix}-model`}
            className={field}
            dir="ltr"
            value={selectedModel}
            disabled={models === null}
            onChange={(e) => onChange(e.target.value ? { connectionId, modelId: e.target.value } : null)}
          >
            <option value="">{models === null ? t('loadingModels') : '—'}</option>
            {withCurrent.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          {error ? (
            <p role="alert" className="mt-1 text-sm text-red-800">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
