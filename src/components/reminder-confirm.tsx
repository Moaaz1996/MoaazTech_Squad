'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { nonCredentialInputProps } from './form-fields';

/** API-069 ParseReminderResponse. */
export interface ParsedReminder {
  text: string;
  dueAt: string | null;
  interpretation?: string;
  ambiguous: boolean;
  alternatives?: string[];
  inPast?: boolean;
}

/** "Remind me …" / "ذكرني …" at the start of a message, after any @mentions. */
export function isReminderRequest(text: string): boolean {
  return /^\s*(?:@\S+\s+)*(?:please\s+)?(?:remind me|set a reminder|ذكرني|ذكّرني|ذكرنى|فكرني)(?![\p{L}])/iu.test(
    text,
  );
}

const NOTICES = [15, 60, 1440] as const;

/**
 * Confirmation card before a reminder is saved (RULE-032): the interpretation of the time, other readings when
 * it is ambiguous, advance notices (RULE-030), then Save. Nothing is saved until the owner confirms; a time in
 * the past cannot be saved (EC-037).
 */
export function ReminderConfirm({
  parsed,
  timeZone,
  onSaved,
  onCancel,
  extraAction,
}: {
  parsed: ParsedReminder;
  timeZone?: string;
  onSaved: (reminder: { id: string; text: string; dueAt: string }) => void;
  onCancel: () => void;
  extraAction?: { label: string; run: () => void };
}) {
  const t = useTranslations('coordinator');
  const locale = useLocale() as Locale;
  const ids = useId();
  const zone = timeZone ?? /\(([^()]+)\)\s*$/.exec(parsed.interpretation ?? '')?.[1] ?? undefined;
  const [text, setText] = useState(parsed.text);
  const options = parsed.dueAt ? [parsed.dueAt, ...(parsed.alternatives ?? [])] : [];
  const [choice, setChoice] = useState(options[0] ?? '');
  const [notices, setNotices] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const format = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: zone,
  });

  async function save() {
    if (!choice || !text.trim()) return;
    setSaving(true);
    setError(null);
    const res = await api<{ id: string; text: string; dueAt: string }>(locale, '/reminders', {
      method: 'POST',
      body: { text: text.trim(), dueAt: choice, ...(notices.length ? { advanceNotices: notices } : {}) },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    setSaving(false);
    if (res.ok) onSaved(res.data);
    else setError(res.problem.detail ?? res.problem.title);
  }

  return (
    <section
      aria-labelledby={`${ids}-title`}
      className="mt-3 rounded-lg border border-brand-700 bg-white p-4"
      data-testid="reminder-confirm"
    >
      <h3 id={`${ids}-title`} className="font-semibold">
        {t('confirmTitle')}
      </h3>
      <label htmlFor={`${ids}-text`} className="mt-2 block text-sm font-medium">
        {t('reminderText')}
      </label>
      <input
        {...nonCredentialInputProps}
        id={`${ids}-text`}
        value={text}
        dir="auto"
        maxLength={500}
        onChange={(e) => setText(e.target.value)}
        className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2"
      />
      {!parsed.dueAt ? (
        <p role="alert" className="mt-2 text-sm text-red-800">
          {t('noTimeFound')}
        </p>
      ) : parsed.inPast ? (
        <p role="alert" className="mt-2 text-sm text-red-800" data-testid="reminder-in-past">
          {t('inPast')}
        </p>
      ) : (
        <fieldset className="mt-3">
          <legend className="text-sm font-medium">
            {parsed.ambiguous ? t('ambiguousQuestion') : t('when')}
          </legend>
          <p className="mt-1 text-sm" data-testid="reminder-interpretation">
            <bdi>{parsed.interpretation}</bdi>
            {parsed.ambiguous ? '?' : null}
          </p>
          {options.length > 1 ? (
            <ul className="mt-2 space-y-1">
              {options.map((o) => (
                <li key={o}>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      {...nonCredentialInputProps}
                      type="radio"
                      name={`${ids}-when`}
                      value={o}
                      checked={choice === o}
                      onChange={() => setChoice(o)}
                    />
                    <bdi dir="ltr">{format.format(new Date(o))}</bdi>
                  </label>
                </li>
              ))}
            </ul>
          ) : null}
        </fieldset>
      )}
      <fieldset className="mt-3">
        <legend className="text-sm font-medium">{t('advanceNotices')}</legend>
        <div className="mt-1 flex flex-wrap gap-3 text-sm">
          {NOTICES.map((n) => (
            <label key={n} className="flex items-center gap-1">
              <input
                {...nonCredentialInputProps}
                type="checkbox"
                checked={notices.includes(n)}
                onChange={(e) =>
                  setNotices((list) => (e.target.checked ? [...list, n] : list.filter((x) => x !== n)))
                }
              />
              {t(`notice_${n}`)}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-600">{t('advanceNoticesHint')}</p>
      </fieldset>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !choice || Boolean(parsed.inPast) || !text.trim()}
          className="rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-60"
          data-testid="reminder-save"
        >
          {t('confirmSave')}
        </button>
        {extraAction ? (
          <button
            type="button"
            onClick={extraAction.run}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 font-medium hover:bg-slate-50"
          >
            {extraAction.label}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 font-medium hover:bg-slate-50"
        >
          {t('cancel')}
        </button>
      </div>
    </section>
  );
}
