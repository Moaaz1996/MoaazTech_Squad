'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api, type Problem } from '../api-client';
import { FormMessage } from '../form-message';
import { MessageText } from '../message-text';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { Chip } from '../ui/chip';
import { HINT } from '../ui/field';
import { useSingleRun } from './use-single-run';

export interface LastCheck {
  ar: boolean;
  en: boolean;
  /** False: the text changed after the check. */
  current: boolean;
  /** Written by the server in the language of the page. */
  when: string;
}

type LanguageProblem = 'language' | 'incomplete' | 'declined' | 'disclaimer';
interface LanguageAnswers {
  passed: boolean;
  answers: { question: string; text: string; problems: LanguageProblem[] }[];
}
interface CheckResult {
  ar: LanguageAnswers;
  en: LanguageAnswers;
  testsLeftToday: number;
}

const problemText = ({ title, detail }: Problem) => (detail ? `${title} ${detail}` : title);

/** US-163 (API-256; RULE-166): two questions in Arabic and two in English to one version; the owner reads the answers. */
export function LanguageCheck({
  agentId,
  version,
  last,
}: {
  agentId: string;
  version: number;
  last: LastCheck | null;
}) {
  const t = useTranslations('admin.agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [result, setResult] = useState<CheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useSingleRun();
  const check = () =>
    void run(async () => {
      setError(null);
      const res = await api<CheckResult>(
        locale,
        `/admin/catalogue/agents/${agentId}/versions/${version}/language-check`,
        { method: 'POST' },
      );
      if (!res.ok) return setError(problemText(res.problem));
      setResult(res.data);
      router.refresh();
    });
  const chip = (language: 'ar' | 'en', passed: boolean) => (
    <Chip tone={passed ? 'ok' : 'err'} data-testid={`check-${language}`}>
      {t(`language_${language}`)}: {t(passed ? 'checkPassed' : 'checkFailed')}
    </Chip>
  );
  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="language-check">
      <SectionTitle>{t('checkTitle')}</SectionTitle>
      <p className={HINT}>{t('checkHelp')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {last ? (
          <>
            {chip('ar', last.ar)}
            {chip('en', last.en)}
            <span className="text-xs text-mute">
              <bdi>{last.when}</bdi>
            </span>
          </>
        ) : (
          <span className="text-mute">{t('checkNever')}</span>
        )}
      </div>
      {last && !last.current ? <p className="mt-2 text-sm text-warn">{t('checkOld')}</p> : null}
      <Button size="sm" variant="secondary" className="mt-3" loading={busy} onClick={check}>
        {t('checkRun')}
      </Button>
      {busy ? (
        <p role="status" className="mt-2 text-sm text-mute">
          {t('checkWaiting')}
        </p>
      ) : null}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      {result ? (
        <div className="mt-4 grid gap-4" data-testid="check-answers">
          {(['ar', 'en'] as const).map((language) => (
            <div key={language}>
              <h3 className="font-semibold">{t(`language_${language}`)}</h3>
              <ul className="mt-2 grid gap-2">
                {result[language].answers.map((answer, i) => (
                  <li key={i} className="rounded-control border border-line p-3 text-sm">
                    <p dir="auto" className="font-medium">
                      {answer.question}
                    </p>
                    <div className="mt-2 break-words">
                      {answer.text ? <MessageText text={answer.text} uiLanguage={locale} /> : '—'}
                    </div>
                    {answer.problems.length > 0 ? (
                      <ul className="mt-2 text-err">
                        {answer.problems.map((problem) => (
                          <li key={problem}>{t(`problem_${problem}`)}</li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="text-xs text-mute">{t('testLeft', { count: result.testsLeftToday })}</p>
        </div>
      ) : null}
    </section>
  );
}
