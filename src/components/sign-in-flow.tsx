'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import QRCode from 'qrcode';
import { useEffect, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';

type Step =
  | { kind: 'password' }
  | { kind: 'code'; challengeToken: string }
  | { kind: 'enroll'; challengeToken: string; factorId: string; otpauthUri: string }
  | { kind: 'recovery'; codes: string[]; next: string };

interface Session {
  user: { uiLanguage: Locale };
}

const input =
  'mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-base focus:border-brand-600 focus:outline-none';
const button =
  'mt-4 w-full rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-60';

/** US-001 sign-in: password (API-002) → TOTP (API-003) or first-time enrolment (API-004/005). */
export function SignInFlow() {
  const t = useTranslations('signIn');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    if (step.kind === 'enroll') {
      QRCode.toDataURL(step.otpauthUri, { margin: 1, width: 200 }).then(setQr, () => setQr(null));
    }
  }, [step]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  }

  function finish(session: Session) {
    router.replace(`/${session.user.uiLanguage}`);
  }

  async function onPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    await run(async () => {
      const res = await api<{ challengeToken: string; mfaEnrollmentRequired: boolean }>(
        locale,
        '/auth/sign-in',
        {
          method: 'POST',
          body: { email: form.get('email'), password: form.get('password') },
        },
      );
      if (!res.ok) return setError(res.problem.title);
      if (!res.data.mfaEnrollmentRequired)
        return setStep({ kind: 'code', challengeToken: res.data.challengeToken });
      const enrol = await api<{ factorId: string; otpauthUri: string }>(locale, '/auth/mfa/enroll', {
        method: 'POST',
        body: { challengeToken: res.data.challengeToken },
      });
      if (!enrol.ok) return setError(enrol.problem.title);
      setStep({ kind: 'enroll', challengeToken: res.data.challengeToken, ...enrol.data });
    });
  }

  async function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'code') return;
    const code = String(new FormData(e.currentTarget).get('code') ?? '')
      .trim()
      .toUpperCase();
    await run(async () => {
      const res = await api<Session>(locale, '/auth/mfa/verify', {
        method: 'POST',
        body: { challengeToken: step.challengeToken, code },
      });
      if (!res.ok) return setError(res.problem.title);
      finish(res.data);
    });
  }

  async function onEnroll(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'enroll') return;
    const code = String(new FormData(e.currentTarget).get('code') ?? '').trim();
    await run(async () => {
      const res = await api<{ session: Session; recoveryCodes: string[] }>(
        locale,
        '/auth/mfa/enroll/confirm',
        {
          method: 'POST',
          body: { challengeToken: step.challengeToken, factorId: step.factorId, code },
        },
      );
      if (!res.ok) return setError(res.problem.title);
      setStep({
        kind: 'recovery',
        codes: res.data.recoveryCodes,
        next: `/${res.data.session.user.uiLanguage}`,
      });
    });
  }

  const message = error ? <FormMessage kind="error">{error}</FormMessage> : null;

  if (step.kind === 'password') {
    return (
      <form onSubmit={onPassword} className="mt-6" noValidate>
        <label className="block text-sm font-medium" htmlFor="email">
          {t('email')}
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          className={input}
          dir="ltr"
        />
        <label className="mt-4 block text-sm font-medium" htmlFor="password">
          {t('password')}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className={input}
        />
        {message}
        <button type="submit" className={button} disabled={busy}>
          {busy ? t('working') : t('submit')}
        </button>
      </form>
    );
  }

  if (step.kind === 'code') {
    return (
      <form onSubmit={onCode} className="mt-6">
        <h2 className="text-lg font-semibold">{t('codeTitle')}</h2>
        <p className="mt-1 text-sm text-slate-700">{t('codeHelp')}</p>
        <label className="mt-4 block text-sm font-medium" htmlFor="code">
          {t('code')}
        </label>
        <input
          id="code"
          name="code"
          autoComplete="one-time-code"
          inputMode="text"
          required
          className={input}
          dir="ltr"
        />
        {message}
        <button type="submit" className={button} disabled={busy}>
          {busy ? t('working') : t('verify')}
        </button>
      </form>
    );
  }

  if (step.kind === 'enroll') {
    const secret = new URL(step.otpauthUri).searchParams.get('secret') ?? '';
    return (
      <form onSubmit={onEnroll} className="mt-6">
        <h2 className="text-lg font-semibold">{t('enrollTitle')}</h2>
        <p className="mt-1 text-sm text-slate-700">{t('enrollHelp')}</p>
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element -- data: URL generated in the browser
          <img
            src={qr}
            alt={t('qrAlt')}
            width={200}
            height={200}
            className="mt-4 rounded-md border border-slate-200"
          />
        ) : null}
        <p className="mt-3 text-sm">
          {t('manualKey')}:{' '}
          <bdi dir="ltr" className="font-mono break-all" data-testid="totp-secret">
            {secret}
          </bdi>
        </p>
        <label className="mt-4 block text-sm font-medium" htmlFor="enroll-code">
          {t('code')}
        </label>
        <input
          id="enroll-code"
          name="code"
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          required
          className={input}
          dir="ltr"
        />
        {message}
        <button type="submit" className={button} disabled={busy}>
          {busy ? t('working') : t('confirm')}
        </button>
      </form>
    );
  }

  return (
    <section className="mt-6" aria-labelledby="recovery-title">
      <h2 id="recovery-title" className="text-lg font-semibold">
        {t('recoveryTitle')}
      </h2>
      <p className="mt-1 text-sm text-slate-700">{t('recoveryHelp')}</p>
      <ul className="mt-4 grid grid-cols-2 gap-2 font-mono" dir="ltr" data-testid="recovery-codes">
        {step.codes.map((code) => (
          <li key={code} className="rounded bg-slate-100 px-2 py-1 text-center">
            {code}
          </li>
        ))}
      </ul>
      <button type="button" className={button} onClick={() => router.replace(step.next)}>
        {t('recoveryDone')}
      </button>
    </section>
  );
}
