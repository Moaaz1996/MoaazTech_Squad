'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';

const field = 'mt-1 block w-full max-w-xs rounded-md border border-slate-300 px-3 py-2';
const primaryButton =
  'rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-60';
const secondaryButton = 'rounded-md border border-slate-300 bg-surface px-3 py-1.5 text-sm hover:bg-slate-50';

export interface BudgetView {
  unit: 'usd' | 'tokens';
  amountMicrosUsd: number | null;
  tokens: number | null;
  hardStop: boolean;
}

/** Decimal US dollars ("20" or "20.50") → micro-units; null when not a positive amount. */
export function dollarsToMicros(value: string): number | null {
  const match = /^\s*(\d{1,9})(?:[.,](\d{1,6}))?\s*$/.exec(value);
  if (!match) return null;
  const micros = Number(match[1]) * 1_000_000 + Number((match[2] ?? '').padEnd(6, '0'));
  return micros > 0 ? micros : null;
}

function microsToDollars(micros: number | null): string {
  if (micros === null) return '';
  return (micros / 1_000_000).toFixed(2);
}

/**
 * US-006 (RULE-054, API-010): the monthly AI budget in US dollars or tokens, alerts at 80 % and 100 %, and the
 * optional hard stop that pauses scheduled AI work (tracking, the daily report summary) until next month.
 */
export function BudgetForm({ initial }: { initial: BudgetView | null }) {
  const t = useTranslations('usage');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [unit, setUnit] = useState<'none' | 'usd' | 'tokens'>(initial?.unit ?? 'none');
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    let budget: unknown = null;
    if (unit === 'usd') {
      const micros = dollarsToMicros(String(form.get('amount') ?? ''));
      if (micros === null) return setMessage({ kind: 'error', text: t('budgetAmountInvalid') });
      budget = { unit, amountMicrosUsd: micros, tokens: null, hardStop: form.get('hardStop') === 'on' };
    } else if (unit === 'tokens') {
      const tokens = Number(String(form.get('tokens') ?? '').replace(/[,\s]/g, ''));
      if (!Number.isInteger(tokens) || tokens < 1) {
        return setMessage({ kind: 'error', text: t('budgetAmountInvalid') });
      }
      budget = { unit, amountMicrosUsd: null, tokens, hardStop: form.get('hardStop') === 'on' };
    }
    const res = await api(locale, '/settings', { method: 'PATCH', body: { budget } });
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setMessage({ kind: 'success', text: t('budgetSaved') });
    router.refresh();
  }

  return (
    <form
      {...nonCredentialFormProps}
      onSubmit={onSubmit}
      className="mt-8 rounded-lg border border-slate-200 bg-surface p-4"
      aria-labelledby={`${ids}-t`}
    >
      <h2 id={`${ids}-t`} className="text-lg font-semibold">
        {t('budgetTitle')}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-slate-700">{t('budgetIntro')}</p>
      <label className="mt-3 block text-sm font-medium" htmlFor={`${ids}-unit`}>
        {t('budgetUnit')}
      </label>
      <select
        {...nonCredentialInputProps}
        id={`${ids}-unit`}
        className={field}
        value={unit}
        onChange={(e) => setUnit(e.target.value as typeof unit)}
        data-testid="budget-unit"
      >
        <option value="none">{t('budgetNone')}</option>
        <option value="usd">{t('budgetUsd')}</option>
        <option value="tokens">{t('budgetTokens')}</option>
      </select>
      {unit === 'usd' ? (
        <label className="mt-3 block text-sm font-medium">
          {t('budgetAmountUsd')}
          <input
            {...nonCredentialInputProps}
            name="amount"
            inputMode="decimal"
            dir="ltr"
            defaultValue={microsToDollars(initial?.amountMicrosUsd ?? null)}
            className={field}
            data-testid="budget-amount"
          />
        </label>
      ) : null}
      {unit === 'tokens' ? (
        <label className="mt-3 block text-sm font-medium">
          {t('budgetAmountTokens')}
          <input
            {...nonCredentialInputProps}
            name="tokens"
            inputMode="numeric"
            dir="ltr"
            defaultValue={initial?.tokens ?? ''}
            className={field}
            data-testid="budget-tokens"
          />
        </label>
      ) : null}
      {unit !== 'none' ? (
        <div className="mt-3 flex items-start gap-2 text-sm">
          <input
            {...nonCredentialInputProps}
            id={`${ids}-hardstop`}
            type="checkbox"
            name="hardStop"
            defaultChecked={initial?.hardStop ?? false}
            className="mt-1"
            aria-describedby={`${ids}-hardstop-help`}
            data-testid="budget-hardstop"
          />
          <div>
            <label htmlFor={`${ids}-hardstop`} className="font-medium">
              {t('hardStop')}
            </label>
            <p id={`${ids}-hardstop-help`} className="text-slate-700">
              {t('hardStopHelp')}
            </p>
          </div>
        </div>
      ) : null}
      <button type="submit" className={`mt-4 ${primaryButton}`} data-testid="budget-save">
        {t('save')}
      </button>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </form>
  );
}

export interface PriceRowView {
  connectionId?: string;
  modelId: string;
  inputMicrosUsdPerMTok: number;
  outputMicrosUsdPerMTok: number;
  microsUsdPerAudioMinute?: number;
}

interface EditableRow {
  key: string;
  connectionId: string;
  modelId: string;
  input: string;
  output: string;
  audio: string;
}

function toEditable(row: PriceRowView, i: number): EditableRow {
  return {
    key: `r${i}`,
    connectionId: row.connectionId ?? '',
    modelId: row.modelId,
    input: microsToDollars(row.inputMicrosUsdPerMTok),
    output: microsToDollars(row.outputMicrosUsdPerMTok),
    audio: row.microsUsdPerAudioMinute === undefined ? '' : String(row.microsUsdPerAudioMinute / 1_000_000),
  };
}

/** Decimal dollars allowing small per-minute prices ("0.0018"); empty → 0. */
function priceToMicros(value: string): number | null {
  if (!value.trim()) return 0;
  const match = /^\s*(\d{1,9})(?:[.,](\d{1,6}))?\s*$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 1_000_000 + Number((match[2] ?? '').padEnd(6, '0'));
}

/**
 * US-006 (API-025): the owner's price table used to estimate cost. Prices in US dollars per million tokens;
 * speech models per audio minute (TD-033). Blank until the owner enters them.
 */
export function PriceTableForm({
  initial,
  connections,
}: {
  initial: PriceRowView[];
  connections: { id: string; label: string }[];
}) {
  const t = useTranslations('usage');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [rows, setRows] = useState<EditableRow[]>(initial.map(toEditable));
  const [counter, setCounter] = useState(initial.length);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  function change(key: string, patch: Partial<EditableRow>) {
    setRows((current) => current.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const items = [];
    for (const row of rows.filter((r) => r.modelId.trim())) {
      const input = priceToMicros(row.input);
      const output = priceToMicros(row.output);
      const audio = row.audio.trim() ? priceToMicros(row.audio) : undefined;
      if (input === null || output === null || audio === null) {
        return setMessage({ kind: 'error', text: t('priceInvalid', { model: row.modelId }) });
      }
      items.push({
        ...(row.connectionId ? { connectionId: row.connectionId } : {}),
        modelId: row.modelId.trim(),
        inputMicrosUsdPerMTok: input,
        outputMicrosUsdPerMTok: output,
        ...(audio === undefined ? {} : { microsUsdPerAudioMinute: audio }),
      });
    }
    const res = await api<{ items: PriceRowView[] }>(locale, '/usage/model-prices', {
      method: 'PUT',
      body: { items },
    });
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setRows(res.data.items.map(toEditable));
    setCounter(res.data.items.length);
    setMessage({ kind: 'success', text: t('pricesSaved') });
    router.refresh();
  }

  return (
    <form
      {...nonCredentialFormProps}
      onSubmit={onSubmit}
      className="mt-8 rounded-lg border border-slate-200 bg-surface p-4"
      aria-labelledby={`${ids}-t`}
    >
      <h2 id={`${ids}-t`} className="text-lg font-semibold">
        {t('pricesTitle')}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-slate-700">{t('pricesIntro')}</p>
      {rows.length === 0 ? <p className="mt-3 text-sm text-slate-700">{t('pricesEmpty')}</p> : null}
      <ul className="mt-3 space-y-3" data-testid="price-rows">
        {rows.map((row, i) => (
          <li key={row.key} className="grid gap-2 rounded-md border border-slate-200 p-3 sm:grid-cols-5">
            <label className="text-sm font-medium sm:col-span-2">
              {t('priceModel')}
              <input
                {...nonCredentialInputProps}
                value={row.modelId}
                dir="ltr"
                maxLength={200}
                onChange={(e) => change(row.key, { modelId: e.target.value })}
                className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1"
                data-testid={`price-model-${i}`}
              />
            </label>
            <label className="text-sm font-medium">
              {t('priceInput')}
              <input
                {...nonCredentialInputProps}
                value={row.input}
                dir="ltr"
                inputMode="decimal"
                onChange={(e) => change(row.key, { input: e.target.value })}
                className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1"
                data-testid={`price-input-${i}`}
              />
            </label>
            <label className="text-sm font-medium">
              {t('priceOutput')}
              <input
                {...nonCredentialInputProps}
                value={row.output}
                dir="ltr"
                inputMode="decimal"
                onChange={(e) => change(row.key, { output: e.target.value })}
                className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1"
                data-testid={`price-output-${i}`}
              />
            </label>
            <label className="text-sm font-medium">
              {t('priceAudio')}
              <input
                {...nonCredentialInputProps}
                value={row.audio}
                dir="ltr"
                inputMode="decimal"
                onChange={(e) => change(row.key, { audio: e.target.value })}
                className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1"
              />
            </label>
            <label className="text-sm font-medium sm:col-span-4">
              {t('priceConnection')}
              <select
                {...nonCredentialInputProps}
                value={row.connectionId}
                onChange={(e) => change(row.key, { connectionId: e.target.value })}
                className="mt-1 block w-full max-w-sm rounded-md border border-slate-300 px-2 py-1"
              >
                <option value="">{t('priceAnyConnection')}</option>
                {connections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end">
              <button
                type="button"
                className={secondaryButton}
                onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}
              >
                {t('priceRemove')}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          className={secondaryButton}
          data-testid="price-add"
          onClick={() => {
            setRows((current) => [
              ...current,
              { key: `n${counter}`, connectionId: '', modelId: '', input: '', output: '', audio: '' },
            ]);
            setCounter((n) => n + 1);
          }}
        >
          {t('priceAdd')}
        </button>
        <button type="submit" className={primaryButton} data-testid="prices-save">
          {t('pricesSave')}
        </button>
      </div>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </form>
  );
}
