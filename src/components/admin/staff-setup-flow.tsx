'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { FormMessage } from '../form-message';
import { fullLoad } from '../full-load';
import { toSubmittedCode } from '../one-time-code';
import { OneTimeCodeInput } from '../one-time-code-input';
import { ConfirmPasswordHint, PasswordReasons, PasswordRulesList, useNewPassword } from '../password-rules';
import { useSecondsUntil } from '../reauth-code-field';
import { Button } from '../ui/button';
import { HINT, INPUT, LABEL, LINK } from '../ui/field';
import { useSingleRun } from './use-single-run';

interface Challenge {
  setupChallengeToken: string;
  emailHint: string;
  resendAvailableAt: string;
}

/**
 * CR-020 C3 (US-130, US-131; API-214, API-200, API-215): from the one-time link. New password twice, then one code by
 * e-mail, then the page for the authenticator app. The password stays in this page's memory until the code is right.
 */
export function StaffSetupFlow({ setupToken }: { setupToken: string }) {
  const t = useTranslations('admin.setup');
  const locale = useLocale() as Locale;
  const ids = useId();
  const fields = useNewPassword();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [over, setOver] = useState(false);
  const [busy, run] = useSingleRun();
  const wait = useSecondsUntil(challenge?.resendAvailableAt ?? null);

  function onPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!fields.ready) return;
    void run(async () => {
      setError(null);
      setReasons([]);
      const res = await api<Challenge>(locale, '/admin/auth/setup', {
        method: 'POST',
        body: { setupToken, newPassword: fields.password, confirmPassword: fields.confirm },
      });
      if (res.ok) return setChallenge(res.data);
      if (res.problem.code === 'INVITATION_INVALID') return setOver(true);
      setReasons(res.problem.reasons ?? []);
      setError(res.problem.title);
    });
  }

  function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!challenge) return;
    const code = toSubmittedCode(String(new FormData(e.currentTarget).get('otp') ?? ''));
    void run(async () => {
      setError(null);
      const res = await api(locale, '/admin/auth/setup/verify', {
        method: 'POST',
        body: {
          setupChallengeToken: challenge.setupChallengeToken,
          code,
          newPassword: fields.password,
        },
      });
      if (res.ok) return fullLoad(`/${locale}/admin/enrol-app`);
      if (res.status === 409 || res.status === 410) return setOver(true);
      setError(res.problem.title);
      setAttempt((n) => n + 1);
    });
  }

  function resend() {
    if (!challenge) return;
    void run(async () => {
      setError(null);
      const res = await api<{ resendAvailableAt: string }>(locale, '/admin/auth/email-code', {
        method: 'POST',
        body: { purpose: 'staff_setup', setupChallengeToken: challenge.setupChallengeToken },
      });
      if (res.ok) return setChallenge({ ...challenge, resendAvailableAt: res.data.resendAvailableAt });
      if (res.status === 401) return setOver(true);
      setError(res.problem.title);
    });
  }

  if (over)
    return (
      <div data-testid="staff-setup-over">
        <FormMessage kind="error">{t('linkOver')}</FormMessage>
      </div>
    );
  if (challenge)
    return (
      <form key="code" className="mt-6" onSubmit={onCode} data-testid="staff-setup-code">
        <p id={`${ids}-sent`} className="text-sm" role="status">
          {t.rich('sent', { hint: challenge.emailHint, address: (chunks) => <bdi dir="ltr">{chunks}</bdi> })}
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
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        <Button type="submit" className="mt-5 w-full" loading={busy}>
          {t('verify')}
        </Button>
        <button type="button" className={`mt-4 text-sm ${LINK}`} onClick={resend} disabled={busy || wait > 0}>
          {wait > 0 ? t('resendIn', { seconds: wait }) : t('resend')}
        </button>
      </form>
    );
  return (
    <form key="password" className="mt-6" onSubmit={onPassword} data-testid="staff-setup-password">
      <p className={HINT}>{t('passwordHelp')}</p>
      <label className={`mt-4 ${LABEL}`}>
        {t('newPassword')}
        <input
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          value={fields.password}
          onChange={(e) => fields.onPassword(e.target.value)}
          aria-describedby={`${ids}-rules`}
          className={`mt-1 ${INPUT} text-base`}
        />
      </label>
      <PasswordRulesList id={`${ids}-rules`} password={fields.password} />
      <label className={`mt-3 ${LABEL}`}>
        {t('confirmPassword')}
        <input
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          value={fields.confirm}
          onChange={(e) => fields.onConfirm(e.target.value)}
          aria-describedby={`${ids}-hint`}
          aria-invalid={fields.confirmTouched && fields.confirm !== fields.password}
          className={`mt-1 ${INPUT} text-base`}
        />
      </label>
      <ConfirmPasswordHint
        id={`${ids}-hint`}
        password={fields.password}
        confirm={fields.confirm}
        touched={fields.confirmTouched}
      />
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      <PasswordReasons reasons={reasons} />
      <Button type="submit" className="mt-5 w-full" loading={busy} disabled={!fields.ready}>
        {t('continue')}
      </Button>
    </form>
  );
}
