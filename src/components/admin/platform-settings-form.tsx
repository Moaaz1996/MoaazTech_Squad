'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL } from '../ui/field';
import { Toggle } from '../ui/toggle';
import { useSingleRun } from './use-single-run';

interface PlatformSettings {
  automaticTrialStart: boolean;
  automaticTrialsPerDay: number;
  automaticTrialsToday: number;
}

/** CR-021 (US-127, API-227; RULE-117, RULE-120): the automatic trial start. Every change needs a reason. */
export function PlatformSettingsForm({
  settings,
  canChange,
}: {
  settings: PlatformSettings;
  canChange: boolean;
}) {
  const t = useTranslations('admin.settings');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [start, setStart] = useState(settings.automaticTrialStart);
  const [perDay, setPerDay] = useState(String(settings.automaticTrialsPerDay));
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, run] = useSingleRun();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      setMessage(null);
      const res = await api<PlatformSettings>(locale, '/admin/settings', {
        method: 'PATCH',
        body: { automaticTrialStart: start, automaticTrialsPerDay: Number(perDay), reason },
      });
      if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
      setReason('');
      setMessage({ kind: 'success', text: t('saved') });
      router.refresh();
    });
  }

  return (
    <section
      className={`${CARD} max-w-2xl p-4 sm:p-5`}
      aria-labelledby={`${id}-title`}
      data-testid="platform-settings"
    >
      <SectionTitle id={`${id}-title`}>{t('trialTitle')}</SectionTitle>
      <form {...nonCredentialFormProps} onSubmit={onSubmit} className="mt-4">
        <Toggle
          id={`${id}-start`}
          name="automaticTrialStart"
          label={t('start')}
          hint={t('startHelp')}
          checked={start}
          disabled={!canChange}
          onChange={(e) => setStart(e.target.checked)}
        />
        <label className={`mt-5 ${LABEL}`} htmlFor={`${id}-per-day`}>
          {t('perDay')}
        </label>
        <input
          {...nonCredentialInputProps}
          id={`${id}-per-day`}
          name="automaticTrialsPerDay"
          type="number"
          min={0}
          max={10000}
          step={1}
          required
          disabled={!canChange}
          value={perDay}
          onChange={(e) => setPerDay(e.target.value)}
          aria-describedby={`${id}-per-day-hint`}
          className={`mt-1 max-w-32 ${INPUT}`}
        />
        <p id={`${id}-per-day-hint`} className={HINT}>
          {t('perDayHelp', { count: settings.automaticTrialsToday })}
        </p>
        {canChange ? (
          <>
            <label className={`mt-5 ${LABEL}`} htmlFor={`${id}-reason`}>
              {t('reason')}
            </label>
            <textarea
              {...nonCredentialInputProps}
              id={`${id}-reason`}
              name="reason"
              required
              maxLength={500}
              rows={2}
              dir="auto"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-describedby={`${id}-reason-hint`}
              className={`mt-1 ${INPUT}`}
            />
            <p id={`${id}-reason-hint`} className={HINT}>
              {t('reasonHelp')}
            </p>
          </>
        ) : (
          <p className={`mt-5 ${HINT}`}>{t('ownerOnly')}</p>
        )}
        {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
        {canChange ? (
          <Button type="submit" className="mt-5" loading={busy}>
            {t('save')}
          </Button>
        ) : null}
      </form>
    </section>
  );
}
