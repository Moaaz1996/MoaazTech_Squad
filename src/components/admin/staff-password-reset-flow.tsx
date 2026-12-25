'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { api } from '../api-client';
import { FormMessage } from '../form-message';
import { toSubmittedCode } from '../one-time-code';
import { OneTimeCodeInput } from '../one-time-code-input';
import { ConfirmPasswordHint, PasswordReasons, PasswordRulesList, useNewPassword } from '../password-rules';
import { useSecondsUntil } from '../reauth-code-field';
import { Button } from '../ui/button';
import { HINT, INPUT, LABEL, LINK } from '../ui/field';
import { PasswordField } from '../ui/password-field';
import { StaffCodeField, staffCodeOf } from './staff-code-field';
import { useSingleRun } from './use-single-run';

interface Reset {
  resetChallengeToken: string;
  resendAvailableAt: string;
}

type Step = 'address' | 'emailCode' | 'password' | 'done';

/**
 * CR-020 C3 (US-135; API-224, API-225; RULE-137, EC-251): address, the e-mailed code, then the app code (or a backup code) with
 * the new password twice. The server checks everything at once at the end, so it never says which code was wrong.
 */
export function StaffPasswordResetFlow() {
  const t = useTranslations('admin.reset');
  const locale = useLocale() as Locale;
  const ids = useId();
  const fields = useNewPassword();
  const [step, setStep] = useState<Step>('address');
  const [address, setAddress] = useState('');
  const [reset, setReset] = useState<Reset | null>(null);
  const [emailCode, setEmailCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [busy, run] = useSingleRun();
  const wait = useSecondsUntil(reset?.resendAvailableAt ?? null);

  async function ask(email: string) {
    setError(null);
    const res = await api<Reset>(locale, '/admin/auth/password-reset', { method: 'POST', body: { email } });
    if (!res.ok) return setError(res.problem.title);
    setAddress(email);
    setReset(res.data);
    setStep('emailCode');
    setAttempt((n) => n + 1);
  }

  function onAddress(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get('email') ?? '').trim();
    void run(() => ask(email));
  }

  function onEmailCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setEmailCode(toSubmittedCode(String(new FormData(e.currentTarget).get('otp') ?? '')));
    setStep('password');
  }

  function onPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reset || !fields.ready) return;
    const code = staffCodeOf(new FormData(e.currentTarget));
    void run(async () => {
      setError(null);
      setReasons([]);
      const res = await api(locale, '/admin/auth/password-reset/complete', {
        method: 'POST',
        body: {
          resetChallengeToken: reset.resetChallengeToken,
          emailCode,
          ...code,
          newPassword: fields.password,
          confirmPassword: fields.confirm,
        },
      });
      if (res.ok) return setStep('done');
      setReasons(res.problem.reasons ?? []);
      setError(res.status === 401 ? t('wrongCodes') : res.problem.title);
      setAttempt((n) => n + 1);
    });
  }

  const message = error ? <FormMessage kind="error">{error}</FormMessage> : null;
  const back = (
    <p className="mt-4 text-sm">
      <Link href="/admin/sign-in" className={LINK}>
        {t('back')}
      </Link>
    </p>
  );
  if (step === 'done')
    return (
      <div data-testid="staff-reset-done">
        <FormMessage kind="success">{t('done')}</FormMessage>
        {back}
      </div>
    );
  if (step === 'address')
    return (
      <form key="address" className="mt-6" onSubmit={onAddress} data-testid="staff-reset-address">
        <label className={LABEL}>
          {t('email')}
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            maxLength={320}
            className={`mt-1 ${INPUT} text-base`}
          />
        </label>
        {message}
        <Button type="submit" className="mt-5 w-full" loading={busy}>
          {t('send')}
        </Button>
        {back}
      </form>
    );
  if (step === 'emailCode')
    return (
      <form key="code" className="mt-6" onSubmit={onEmailCode} data-testid="staff-reset-code">
        <p id={`${ids}-sent`} className="text-sm" role="status">
          {t('sent')}
        </p>
        <label className={`mt-4 ${LABEL}`} htmlFor={`${ids}-code`}>
          {t('code')}
        </label>
        <OneTimeCodeInput
          key={attempt}
          id={`${ids}-code`}
          busy={busy}
          focusOnMount
          describedBy={`${ids}-sent`}
          className={`mt-1 ${INPUT} text-base`}
        />
        {message}
        <Button type="submit" className="mt-5 w-full" loading={busy}>
          {t('continue')}
        </Button>
        <button
          type="button"
          className={`mt-4 text-sm ${LINK}`}
          onClick={() => void run(() => ask(address))}
          disabled={busy || wait > 0}
        >
          {wait > 0 ? t('resendIn', { seconds: wait }) : t('resend')}
        </button>
        {back}
      </form>
    );
  return (
    <form key="password" className="mt-6" onSubmit={onPassword} data-testid="staff-reset-password">
      <p className={HINT}>{t('appHelp')}</p>
      <StaffCodeField attempt={attempt} busy={busy} focus />
      <PasswordField
        label={t('newPassword')}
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
        label={t('confirmPassword')}
        name="confirmPassword"
        autoComplete="new-password"
        required
        value={fields.confirm}
        onChange={(e) => fields.onConfirm(e.target.value)}
        aria-describedby={`${ids}-hint`}
        aria-invalid={fields.confirmTouched && fields.confirm !== fields.password}
      />
      <ConfirmPasswordHint
        id={`${ids}-hint`}
        password={fields.password}
        confirm={fields.confirm}
        touched={fields.confirmTouched}
      />
      {message}
      <PasswordReasons reasons={reasons} />
      <Button type="submit" className="mt-5 w-full" loading={busy} disabled={!fields.ready}>
        {t('save')}
      </Button>
      <button
        type="button"
        className={`mt-4 text-sm ${LINK}`}
        disabled={busy}
        onClick={() => {
          setError(null);
          setStep('emailCode');
        }}
      >
        {t('otherCode')}
      </button>
    </form>
  );
}
