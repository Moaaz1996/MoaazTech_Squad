'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT } from '../ui/field';
import { BackupCodesOnce, type BackupCodeSet } from '../backup-codes';
import { StaffAppSetup } from './staff-app-setup';
import { StaffPasswordForm } from './staff-password-form';
import { StaffReauthForm } from './staff-reauth-form';

type Action = 'codes' | 'app' | 'password';
type Step =
  | { kind: 'idle'; done?: Action }
  | { kind: 'confirm'; action: Action }
  | { kind: 'codes'; set: BackupCodeSet }
  | { kind: 'app'; reauthToken: string }
  | { kind: 'password'; reauthToken: string };

const CONFIRM = { codes: 'confirmCodes', app: 'confirmApp', password: 'confirmPassword' } as const;

/** CR-020 C3 (US-133..US-135; API-201, API-216, API-217, API-222, API-223): new backup codes, another authenticator app, or a new password. */
export function StaffSecurity({ remaining, total, low }: { remaining: number; total: number; low: boolean }) {
  const t = useTranslations('admin.security');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: 'idle' });

  function begin(action: Action) {
    setStep({ kind: 'confirm', action });
  }

  function finish(action: Action) {
    setStep({ kind: 'idle', done: action });
    router.refresh();
  }

  async function confirmed(action: Action, reauthToken: string): Promise<string | undefined> {
    if (action !== 'codes') {
      setStep({ kind: action, reauthToken });
      return undefined;
    }
    const res = await api<BackupCodeSet>(locale, '/admin/auth/backup-codes', {
      method: 'POST',
      headers: { 'X-Reauth-Token': reauthToken },
    });
    if (!res.ok) return res.problem.title;
    setStep({ kind: 'codes', set: res.data });
    return undefined;
  }

  if (step.kind === 'codes')
    return (
      <div className={`${CARD} max-w-md p-4 sm:p-5`}>
        <BackupCodesOnce portal set={step.set} onSaved={() => finish('codes')} />
      </div>
    );
  if (step.kind === 'app')
    return (
      <div className={`${CARD} max-w-md p-4 sm:p-5`}>
        <SectionTitle>{t('appTitle')}</SectionTitle>
        <StaffAppSetup reauthToken={step.reauthToken} onDone={() => finish('app')} />
      </div>
    );
  if (step.kind === 'password')
    return (
      <div className={`${CARD} max-w-md p-4 sm:p-5`}>
        <SectionTitle>{t('passwordTitle')}</SectionTitle>
        <StaffPasswordForm
          reauthToken={step.reauthToken}
          onDone={() => finish('password')}
          onCancel={() => setStep({ kind: 'idle' })}
        />
      </div>
    );
  if (step.kind === 'confirm')
    return (
      <div className={`${CARD} max-w-md p-4 sm:p-5`}>
        <SectionTitle>{t('confirmTitle')}</SectionTitle>
        <p className={HINT}>{t(CONFIRM[step.action])}</p>
        <StaffReauthForm
          className="mt-4"
          onConfirmed={(token) => confirmed(step.action, token)}
          onCancel={() => setStep({ kind: 'idle' })}
        />
      </div>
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
      <section className={`${CARD} p-4 sm:p-5`}>
        <SectionTitle>{t('passwordTitle')}</SectionTitle>
        <p className={HINT}>{t('passwordHelp')}</p>
        <Button variant="secondary" className="mt-4" onClick={() => begin('password')}>
          {t('changePassword')}
        </Button>
      </section>
    </div>
  );
}
