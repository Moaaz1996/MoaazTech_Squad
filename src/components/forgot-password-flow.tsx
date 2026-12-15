'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { toSubmittedCode } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';
import { useSecondsUntil } from './reauth-code-field';
import { buttonClasses } from './ui/button';
import { HINT, INPUT, LABEL, LINK } from './ui/field';

type Step =
  | { kind: 'email' }
  | { kind: 'code'; email: string; resendAt: string }
  | { kind: 'app'; resetToken: string }
  | { kind: 'new'; resetToken: string };

const input = `mt-1 ${INPUT} text-base`;
const button = `mt-5 w-full ${buttonClasses('primary')} disabled:opacity-60`;
const REASONS = ['too_short', 'too_long', 'same_as_current', 'found_in_breach'] as const;

/**
 * CR-017 forgot password (US-100, UC-027, FR-116, RULE-095; owner decision Q-18), from the sign-in page:
 * e-mail (API-125: the same answer whether or not the address has an account) → the e-mailed reset code (API-126)
 * → the authenticator app code as well when the app is on (API-127; the mailbox alone never resets such an
 * account) → the new password twice (API-128, RULE-092 policy) → every session ends → the sign-in page.
 * The codes are never shown or returned (RULE-094).
 */
export function ForgotPasswordFlow() {
  const t = useTranslations('forgotPassword');
  const tp = useTranslations('changePassword');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [step, setStep] = useState<Step>({ kind: 'email' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);
  const wait = useSecondsUntil(step.kind === 'code' ? step.resendAt : null);

  async function run(fn: () => Promise<void>) {
    if (inFlight.current) return;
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

  function startAgain(message: string | null = null) {
    setReasons([]);
    setStep({ kind: 'email' });
    setError(message);
  }

  async function ask(email: string) {
    await run(async () => {
      const res = await api<{ message: string }>(locale, '/auth/password-reset', {
        method: 'POST',
        body: { email },
      });
      if (!res.ok) return setError(res.problem.title);
      setStep({ kind: 'code', email, resendAt: new Date(Date.now() + 60_000).toISOString() });
    });
  }

  async function onEmail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await ask(String(new FormData(e.currentTarget).get('email') ?? '').trim());
  }

  async function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'code') return;
    const code = toSubmittedCode(String(new FormData(e.currentTarget).get('otp') ?? ''));
    await run(async () => {
      const res = await api<{ resetToken: string; appCodeRequired: boolean }>(
        locale,
        '/auth/password-reset/verify',
        { method: 'POST', body: { email: step.email, code } },
      );
      if (!res.ok) {
        setError(res.problem.title);
        return setAttempt((n) => n + 1);
      }
      setAttempt(0);
      setStep(
        res.data.appCodeRequired
          ? { kind: 'app', resetToken: res.data.resetToken }
          : { kind: 'new', resetToken: res.data.resetToken },
      );
    });
  }

  async function onAppCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'app') return;
    const code = toSubmittedCode(String(new FormData(e.currentTarget).get('otp') ?? ''));
    await run(async () => {
      const res = await api(locale, '/auth/password-reset/app-code', {
        method: 'POST',
        body: { resetToken: step.resetToken, code },
      });
      if (!res.ok) {
        if (res.status === 409) return setStep({ kind: 'new', resetToken: step.resetToken });
        setError(res.problem.title);
        return setAttempt((n) => n + 1);
      }
      setStep({ kind: 'new', resetToken: step.resetToken });
    });
  }

  async function onNew(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'new') return;
    const form = new FormData(e.currentTarget);
    const next = String(form.get('newPassword') ?? '');
    setReasons([]);
    if (next !== String(form.get('confirmPassword') ?? '')) {
      setError(tp('mismatch'));
      return;
    }
    await run(async () => {
      const res = await api<{ signedOut: true }>(locale, '/auth/password-reset/complete', {
        method: 'POST',
        body: { resetToken: step.resetToken, newPassword: next },
      });
      if (!res.ok) {
        if (res.status === 401) return startAgain(t('expired'));
        if (res.problem.code === 'PASSWORD_TOO_WEAK')
          setReasons((res.problem.reasons ?? []).filter((r) => (REASONS as readonly string[]).includes(r)));
        return setError(res.problem.title);
      }
      router.replace(`/${locale}/sign-in?reset=1`);
      router.refresh();
    });
  }

  return (
    <div className="mt-6" data-testid="forgot-password">
      {step.kind === 'email' ? (
        <form key="email" onSubmit={(e) => void onEmail(e)} data-testid="forgot-email">
          <p className={HINT}>{t('intro')}</p>
          <label className={`mt-4 ${LABEL}`}>
            {t('email')}
            <input
              name="email"
              type="email"
              autoComplete="username"
              required
              maxLength={254}
              className={input}
            />
          </label>
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <button type="submit" className={button} disabled={busy}>
            {busy ? t('working') : t('submit')}
          </button>
        </form>
      ) : null}

      {step.kind === 'code' ? (
        <form key="code" onSubmit={(e) => void onCode(e)} data-testid="forgot-code">
          <p id={`${ids}-sent`} className="text-sm" role="status">
            {t('sent')}
          </p>
          <label className={`mt-4 ${LABEL}`} htmlFor={`${ids}-code`}>
            {t('code')}
          </label>
          <OneTimeCodeInput
            key={`code-${attempt}`}
            id={`${ids}-code`}
            busy={busy}
            focusOnMount
            describedBy={`${ids}-sent`}
            className={input}
          />
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <button type="submit" className={button} disabled={busy}>
            {busy ? t('working') : t('verify')}
          </button>
          <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm">
            <button
              type="button"
              className={LINK}
              onClick={() => void ask(step.email)}
              disabled={busy || wait > 0}
              data-testid="forgot-resend"
            >
              {wait > 0 ? t('resendIn', { seconds: wait }) : t('resend')}
            </button>
            <button type="button" className={LINK} onClick={() => startAgain()} disabled={busy}>
              {t('startOver')}
            </button>
          </div>
        </form>
      ) : null}

      {step.kind === 'app' ? (
        <form key="app" onSubmit={(e) => void onAppCode(e)} data-testid="forgot-app">
          <h2 className="font-semibold">{t('appTitle')}</h2>
          <p id={`${ids}-app-help`} className={HINT}>
            {t('appHelp')}
          </p>
          <label className={`mt-4 ${LABEL}`} htmlFor={`${ids}-app`}>
            {t('appCode')}
          </label>
          <OneTimeCodeInput
            key={`app-${attempt}`}
            id={`${ids}-app`}
            busy={busy}
            focusOnMount
            describedBy={`${ids}-app-help`}
            className={input}
          />
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <button type="submit" className={button} disabled={busy}>
            {busy ? t('working') : t('verify')}
          </button>
          <p className={`mt-4 ${HINT}`}>{t('phoneLost')}</p>
          <button
            type="button"
            className={`mt-3 text-sm ${LINK}`}
            onClick={() => startAgain()}
            disabled={busy}
          >
            {t('startOver')}
          </button>
        </form>
      ) : null}

      {step.kind === 'new' ? (
        <form key="new" onSubmit={(e) => void onNew(e)} data-testid="forgot-new">
          <h2 className="font-semibold">{t('newTitle')}</h2>
          <p className={HINT}>{t('allSignedOut')}</p>
          <label className={`mt-4 ${LABEL}`}>
            {t('new')}
            <input
              name="newPassword"
              type="password"
              autoComplete="new-password"
              required
              aria-describedby={`${ids}-rules`}
              className={input}
            />
          </label>
          <p id={`${ids}-rules`} className={HINT}>
            {tp('rules')}
          </p>
          <label className={`mt-3 ${LABEL}`}>
            {t('confirm')}
            <input
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              className={input}
            />
          </label>
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          {reasons.length > 0 ? (
            <ul className="mt-2 list-inside list-disc text-sm text-err" data-testid="password-reasons">
              {reasons.map((r) => (
                <li key={r}>{tp(`reason_${r}` as 'reason_too_short')}</li>
              ))}
            </ul>
          ) : null}
          <button type="submit" className={button} disabled={busy}>
            {busy ? t('working') : t('submitNew')}
          </button>
        </form>
      ) : null}
    </div>
  );
}
