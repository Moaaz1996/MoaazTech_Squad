'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { BackupCodeInput } from './backup-code-input';
import { FormMessage } from './form-message';
import { codeOf, toSubmittedCode } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';
import { ConfirmPasswordHint, PasswordReasons, PasswordRulesList, useNewPassword } from './password-rules';
import {
  usePasswordSaveStatus,
  type PasswordSaveOutcome,
  type PasswordSavePending,
} from './password-save-status';
import { useSecondsUntil } from './reauth-code-field';
import { buttonClasses } from './ui/button';
import { HINT, INPUT, LABEL, LINK } from './ui/field';
import { PasswordField } from './ui/password-field';

type Step =
  | { kind: 'email' }
  | { kind: 'code'; email: string; resendAt: string }
  | { kind: 'app'; resetToken: string; method: 'totp' | 'backup_code' }
  | { kind: 'new'; resetToken: string }
  | { kind: 'pending'; resetToken: string; save: PasswordSavePending };

const input = `mt-1 ${INPUT} text-base`;
const button = `mt-5 w-full ${buttonClasses('primary')} disabled:opacity-60`;

/**
 * CR-017 forgot password (US-100, UC-027, FR-116, RULE-095; owner decision Q-18), from the sign-in page:
 * e-mail (API-125: the same answer whether or not the address has an account) → the e-mailed reset code (API-126)
 * → the authenticator app code, or a backup code, as well when the app is on (API-127; the mailbox alone never resets such an
 * account) → the new password twice (API-128, RULE-092 policy) → every session ends → the sign-in page.
 * The codes are never shown or returned (RULE-094).
 * CR-018: the rules list under the new password (RULE-098, live; the button stays disabled until every rule is met
 * and the confirm value matches; the confirm value is sent); the save result (RULE-099): saved → sign-in page; not
 * saved → "not changed, try again" on the same step (the reset stays usable); pending → "couldn't confirm yet" while
 * the page asks API-129 every 10 s (Q-8: a background "not saved" of a reset is shown here only).
 */
export function ForgotPasswordFlow() {
  const t = useTranslations('forgotPassword');
  const tr = useTranslations('passwordRules');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [step, setStep] = useState<Step>({ kind: 'email' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);
  const fields = useNewPassword();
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
    fields.reset();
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
          ? { kind: 'app', resetToken: res.data.resetToken, method: 'totp' }
          : { kind: 'new', resetToken: res.data.resetToken },
      );
    });
  }

  async function onAppCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'app') return;
    const code = codeOf(new FormData(e.currentTarget), step.method);
    await run(async () => {
      const res = await api(locale, '/auth/password-reset/app-code', {
        method: 'POST',
        body: { resetToken: step.resetToken, method: step.method, code },
      });
      if (!res.ok) {
        if (res.status === 409) return setStep({ kind: 'new', resetToken: step.resetToken });
        setError(res.problem.title);
        return setAttempt((n) => n + 1);
      }
      setStep({ kind: 'new', resetToken: step.resetToken });
    });
  }

  function done() {
    router.replace(`/${locale}/sign-in?reset=1`);
    router.refresh();
  }

  // CR-018 RULE-099: the background check's result reaches this page through API-129 (Q-8: only here for a reset).
  usePasswordSaveStatus(step.kind === 'pending' ? step.save : null, (outcome: PasswordSaveOutcome) => {
    if (step.kind !== 'pending') return;
    if (outcome === 'saved') return done();
    if (outcome === 'not_saved') {
      fields.reset();
      setStep({ kind: 'new', resetToken: step.resetToken });
      return setError(tr('notSaved'));
    }
    startAgain(t('expired'));
  });

  async function onNew(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'new') return;
    setReasons([]);
    if (!fields.ready) return; // RULE-098: the button is disabled; Enter in a field does nothing either
    await run(async () => {
      const res = await api<{ signedOut: true } | PasswordSavePending>(
        locale,
        '/auth/password-reset/complete',
        {
          method: 'POST',
          body: {
            resetToken: step.resetToken,
            newPassword: fields.password,
            confirmPassword: fields.confirm,
          },
        },
      );
      if (!res.ok) {
        if (res.status === 401) return startAgain(t('expired'));
        if (res.problem.code === 'PASSWORD_TOO_WEAK') setReasons(res.problem.reasons ?? []);
        return setError(res.problem.title);
      }
      if (res.status === 202 && 'saveToken' in res.data) {
        return setStep({ kind: 'pending', resetToken: step.resetToken, save: res.data });
      }
      done();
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
            {t(step.method === 'totp' ? 'appHelp' : 'backupHelp')}
          </p>
          <label className={`mt-4 ${LABEL}`} htmlFor={`${ids}-app`}>
            {t(step.method === 'totp' ? 'appCode' : 'backupCode')}
          </label>
          {step.method === 'totp' ? (
            <OneTimeCodeInput
              key={`app-${attempt}`}
              id={`${ids}-app`}
              busy={busy}
              focusOnMount
              describedBy={`${ids}-app-help`}
              className={input}
            />
          ) : (
            <BackupCodeInput
              key={`backup-${attempt}`}
              id={`${ids}-app`}
              busy={busy}
              focusOnMount
              describedBy={`${ids}-app-help`}
              className={input}
            />
          )}
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <button type="submit" className={button} disabled={busy}>
            {busy ? t('working') : t('verify')}
          </button>
          <button
            type="button"
            className={`mt-4 block text-sm ${LINK}`}
            onClick={() => {
              setError(null);
              setStep({ ...step, method: step.method === 'totp' ? 'backup_code' : 'totp' });
            }}
            disabled={busy}
          >
            {t(step.method === 'totp' ? 'useBackup' : 'useApp')}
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
          <PasswordField
            label={t('new')}
            name="newPassword"
            autoComplete="new-password"
            required
            value={fields.password}
            onChange={(e) => fields.onPassword(e.target.value)}
            aria-describedby={`${ids}-rules`}
            className="mt-4"
          />
          <PasswordRulesList id={`${ids}-rules`} password={fields.password} />
          <PasswordField
            label={t('confirm')}
            name="confirmPassword"
            autoComplete="new-password"
            required
            value={fields.confirm}
            onChange={(e) => fields.onConfirm(e.target.value)}
            aria-describedby={`${ids}-confirm-hint`}
            aria-invalid={fields.confirmTouched && fields.confirm !== fields.password}
          />
          <ConfirmPasswordHint
            id={`${ids}-confirm-hint`}
            password={fields.password}
            confirm={fields.confirm}
            touched={fields.confirmTouched}
          />
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <PasswordReasons reasons={reasons} />
          <button
            type="submit"
            className={button}
            disabled={busy || !fields.ready}
            data-testid="forgot-new-submit"
          >
            {busy ? t('working') : t('submitNew')}
          </button>
        </form>
      ) : null}

      {step.kind === 'pending' ? (
        <div data-testid="password-save-pending">
          <FormMessage kind="success">{tr('savePendingNow')}</FormMessage>
        </div>
      ) : null}
    </div>
  );
}
