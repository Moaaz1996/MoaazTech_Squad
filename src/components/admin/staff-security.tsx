'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL } from '../ui/field';
import { BackupCodesOnce, type BackupCodeSet } from './backup-codes';
import { StaffAppSetup } from './staff-app-setup';
import { StaffCodeField, staffCodeOf } from './staff-code-field';
import { useSingleRun } from './use-single-run';

type Action = 'codes' | 'app';
type Step =
  | { kind: 'idle'; done?: Action }
  | { kind: 'confirm'; action: Action }
  | { kind: 'codes'; set: BackupCodeSet }
  | { kind: 'app'; reauthToken: string };

/** CR-020 C3 (US-133, US-134; API-201, API-216, API-217, API-222): new backup codes, or another authenticator app. */
export function StaffSecurity({ remaining, total, low }: { remaining: number; total: number; low: boolean }) {
  const t = useTranslations('admin.security');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, run] = useSingleRun();

  function begin(action: Action) {
    setError(null);
    setAttempt(0);
    setStep({ kind: 'confirm', action });
  }

  function finish(action: Action) {
    setStep({ kind: 'idle', done: action });
    router.refresh();
  }

  function onConfirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'confirm') return;
    const { action } = step;
    const form = new FormData(e.currentTarget);
    void run(async () => {
      setError(null);
      const proof = await api<{ reauthToken: string }>(locale, '/admin/auth/reauthenticate', {
        method: 'POST',
        body: { password: String(form.get('password') ?? ''), ...staffCodeOf(form) },
      });
      if (!proof.ok) {
        setError(proof.problem.title);
        return setAttempt((n) => n + 1);
      }
      const { reauthToken } = proof.data;
      if (action === 'app') return setStep({ kind: 'app', reauthToken });
      const res = await api<BackupCodeSet>(locale, '/admin/auth/backup-codes', {
        method: 'POST',
        headers: { 'X-Reauth-Token': reauthToken },
      });
      if (!res.ok) return setError(res.problem.title);
      setStep({ kind: 'codes', set: res.data });
    });
  }

  if (step.kind === 'codes')
    return (
      <div className={`${CARD} max-w-md p-4 sm:p-5`}>
        <BackupCodesOnce set={step.set} onSaved={() => finish('codes')} />
      </div>
    );
  if (step.kind === 'app')
    return (
      <div className={`${CARD} max-w-md p-4 sm:p-5`}>
        <SectionTitle>{t('appTitle')}</SectionTitle>
        <StaffAppSetup reauthToken={step.reauthToken} onDone={() => finish('app')} />
      </div>
    );
  if (step.kind === 'confirm')
    return (
      <form className={`${CARD} max-w-md p-4 sm:p-5`} onSubmit={onConfirm} data-testid="staff-reauth">
        <SectionTitle>{t('confirmTitle')}</SectionTitle>
        <p className={HINT}>{t(step.action === 'app' ? 'confirmApp' : 'confirmCodes')}</p>
        <label className={`mt-4 ${LABEL}`}>
          {t('password')}
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={256}
            className={`mt-1 ${INPUT} text-base`}
          />
        </label>
        <StaffCodeField attempt={attempt} busy={busy} />
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button type="submit" loading={busy}>
            {t('continue')}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => setStep({ kind: 'idle' })}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    );
  return (
    <div className="max-w-2xl space-y-6">
      {step.done ? <FormMessage kind="success">{t(`done_${step.done}`)}</FormMessage> : null}
      <section className={`${CARD} p-4 sm:p-5`} data-testid="staff-backup-codes">
        <SectionTitle>{t('codesTitle')}</SectionTitle>
        <p className={HINT}>{t('codesHelp')}</p>
        <p className="mt-3 text-sm font-medium">{t('codesLeft', { remaining, total })}</p>
        {low ? <FormMessage kind="error">{t('codesLow')}</FormMessage> : null}
        <Button variant="secondary" className="mt-4" onClick={() => begin('codes')}>
          {t('newCodes')}
        </Button>
      </section>
      <section className={`${CARD} p-4 sm:p-5`}>
        <SectionTitle>{t('appTitle')}</SectionTitle>
        <p className={HINT}>{t('appHelp')}</p>
        <Button variant="secondary" className="mt-4" onClick={() => begin('app')}>
          {t('replaceApp')}
        </Button>
      </section>
    </div>
  );
}
