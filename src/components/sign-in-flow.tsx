'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import QRCode from 'qrcode';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { toSubmittedCode } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';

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

/**
 * US-001 sign-in: password (API-002) → TOTP (API-003) or first-time enrolment (API-004/005).
 *
 * DEF-023: every step is its own keyed `<form>`, so React never reuses the password step's form or `<input>` for
 * the code step (it did: the code field kept the password the browser had filled). Only step 1 has credential
 * autocomplete (`username`, `current-password`); the code steps hold one one-time-code field and no password.
 * ENH-002: six digits submit the code step by themselves; a recovery code uses the button.
 */
export function SignInFlow() {
  const t = useTranslations('signIn');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  /** Sign-in step 2: authenticator code (or a pasted recovery code), or the manual recovery-code mode. */
  const [codeMode, setCodeMode] = useState<'any' | 'recovery'>('any');
  /** Bumped after a wrong code: the code field is mounted again, empty and focused. */
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);

  useEffect(() => {
    if (step.kind === 'enroll') {
      QRCode.toDataURL(step.otpauthUri, { margin: 1, width: 200 }).then(setQr, () => setQr(null));
    }
  }, [step]);

  async function run(fn: () => Promise<void>) {
    if (inFlight.current) return; // no double submit (Enter pressed during an automatic submit)
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function wrongCode(message: string) {
    setError(message);
    setAttempt((n) => n + 1);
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
    const code = toSubmittedCode(String(new FormData(e.currentTarget).get('otp') ?? ''));
    await run(async () => {
      const res = await api<Session>(locale, '/auth/mfa/verify', {
        method: 'POST',
        body: { challengeToken: step.challengeToken, code },
      });
      if (!res.ok) return wrongCode(res.problem.title);
      finish(res.data);
    });
  }

  async function onEnroll(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'enroll') return;
    const code = toSubmittedCode(String(new FormData(e.currentTarget).get('otp') ?? ''));
    await run(async () => {
      const res = await api<{ session: Session; recoveryCodes: string[] }>(
        locale,
        '/auth/mfa/enroll/confirm',
        {
          method: 'POST',
          body: { challengeToken: step.challengeToken, factorId: step.factorId, code },
        },
      );
      if (!res.ok) return wrongCode(res.problem.title);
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
      <form key="password" onSubmit={onPassword} className="mt-6" noValidate>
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
    const recovery = codeMode === 'recovery';
    const fieldId = recovery ? 'recovery-code' : 'mfa-code';
    return (
      <form key="code" onSubmit={onCode} className="mt-6" aria-labelledby="code-title">
        <h2 id="code-title" className="text-lg font-semibold">
          {t('codeTitle')}
        </h2>
        <p id="code-help" className="mt-1 text-sm text-slate-700">
          {recovery ? t('recoveryCodeHelp') : t('codeHelp')}
        </p>
        <label className="mt-4 block text-sm font-medium" htmlFor={fieldId}>
          {recovery ? t('recoveryCode') : t('code')}
        </label>
        <OneTimeCodeInput
          key={`${codeMode}-${attempt}`}
          id={fieldId}
          mode={codeMode}
          busy={busy}
          focusOnMount
          describedBy="code-help"
          className={input}
        />
        {message}
        <button type="submit" className={button} disabled={busy}>
          {busy ? t('working') : t('verify')}
        </button>
        <button
          type="button"
          className="mt-3 text-sm font-medium text-brand-700 underline"
          onClick={() => {
            setError(null);
            setCodeMode(recovery ? 'any' : 'recovery');
          }}
          disabled={busy}
        >
          {recovery ? t('useAuthenticator') : t('useRecoveryCode')}
        </button>
      </form>
    );
  }

  if (step.kind === 'enroll') {
    const secret = new URL(step.otpauthUri).searchParams.get('secret') ?? '';
    return (
      <form key="enroll" onSubmit={onEnroll} className="mt-6">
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
        <OneTimeCodeInput
          key={attempt}
          id="enroll-code"
          mode="totp"
          busy={busy}
          focusOnMount={attempt > 0}
          className={input}
        />
        {message}
        <button type="submit" className={button} disabled={busy}>
          {busy ? t('working') : t('confirm')}
        </button>
      </form>
    );
  }

  return (
    <section key="recovery" className="mt-6" aria-labelledby="recovery-title">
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
