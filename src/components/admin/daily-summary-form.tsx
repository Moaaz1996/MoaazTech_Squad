'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import { LOCALES, type Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { CHECK, HINT, INPUT, LABEL, SELECT } from '../ui/field';
import { Toggle } from '../ui/toggle';
import { useSingleRun } from './use-single-run';

type DailySummaryTopic = 'new_accounts' | 'trials_ending' | 'staff_changes' | 'errors';
interface DailySummarySettings {
  enabled: boolean;
  time: string;
  topics: DailySummaryTopic[];
  language: Locale;
}

/** Every full and half hour of the day. */
const TIMES = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 === 0 ? '00' : '30'}`,
);

/** DEV-261 (API-227; SEC-079, RULE-117): the daily e-mail to the platform owner. Every change needs a reason. */
export function DailySummaryForm({
  summary,
  allTopics,
  canChange,
}: {
  summary: DailySummarySettings;
  allTopics: readonly DailySummaryTopic[];
  canChange: boolean;
}) {
  const t = useTranslations('admin.settings');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [enabled, setEnabled] = useState(summary.enabled);
  const [time, setTime] = useState(summary.time);
  const [topics, setTopics] = useState<readonly DailySummaryTopic[]>(summary.topics);
  const [language, setLanguage] = useState<Locale>(summary.language);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, run] = useSingleRun();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      setMessage(null);
      if (topics.length === 0) return setMessage({ kind: 'error', text: t('summaryTopicsNone') });
      const res = await api(locale, '/admin/settings', {
        method: 'PATCH',
        body: { dailySummary: { enabled, time, topics, language }, reason },
      });
      if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
      setReason('');
      setMessage({ kind: 'success', text: t('saved') });
      router.refresh();
    });
  }

  return (
    <section
      className={`${CARD} mt-6 max-w-2xl p-4 sm:p-5`}
      aria-labelledby={`${id}-title`}
      data-testid="daily-summary-settings"
    >
      <SectionTitle id={`${id}-title`}>{t('summaryTitle')}</SectionTitle>
      <form {...nonCredentialFormProps} onSubmit={onSubmit} className="mt-4">
        <Toggle
          id={`${id}-enabled`}
          name="enabled"
          label={t('summaryOn')}
          hint={t('summaryOnHelp')}
          checked={enabled}
          disabled={!canChange}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={LABEL} htmlFor={`${id}-time`}>
              {t('summaryTime')}
            </label>
            <select
              {...nonCredentialInputProps}
              id={`${id}-time`}
              name="time"
              dir="ltr"
              value={time}
              disabled={!canChange}
              onChange={(e) => setTime(e.target.value)}
              aria-describedby={`${id}-time-hint`}
              className={`mt-1 ${SELECT}`}
            >
              {TIMES.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
            <p id={`${id}-time-hint`} className={HINT}>
              {t('summaryTimeHelp')}
            </p>
          </div>
          <div>
            <label className={LABEL} htmlFor={`${id}-language`}>
              {t('summaryLanguage')}
            </label>
            <select
              {...nonCredentialInputProps}
              id={`${id}-language`}
              name="language"
              value={language}
              disabled={!canChange}
              onChange={(e) => setLanguage(e.target.value as Locale)}
              className={`mt-1 ${SELECT}`}
            >
              {LOCALES.map((value) => (
                <option key={value} value={value}>
                  {t(`summaryLanguage_${value}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <fieldset className="mt-5" disabled={!canChange}>
          <legend className={LABEL}>{t('summaryTopics')}</legend>
          <div className="mt-2 grid gap-2">
            {allTopics.map((topic) => (
              <label key={topic} className="flex items-start gap-2 text-sm">
                <input
                  {...nonCredentialInputProps}
                  type="checkbox"
                  name={topic}
                  checked={topics.includes(topic)}
                  onChange={(e) =>
                    setTopics(allTopics.filter((x) => (x === topic ? e.target.checked : topics.includes(x))))
                  }
                  className={`mt-0.5 ${CHECK}`}
                />
                <span>{t(`summaryTopic_${topic}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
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
