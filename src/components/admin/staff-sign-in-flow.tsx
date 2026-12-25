'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { api } from '../api-client';
import { FormMessage } from '../form-message';
import { fullLoad } from '../full-load';
import { Button } from '../ui/button';
import { PasswordField } from '../ui/password-field';
import { INPUT, LABEL, LINK } from '../ui/field';
import { StaffCodeField, staffCodeOf } from './staff-code-field';
import { useSingleRun } from './use-single-run';

/** CR-020 C3 (US-128; API-198, API-199): password of the staff identity, then the authenticator app or a backup code. */
export function StaffSignInFlow() {
  const t = useTranslations('admin.signIn');
  const locale = useLocale() as Locale;
  const [challenge, setChallenge] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, run] = useSingleRun();

  function onPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void run(async () => {
      setError(null);
      const res = await api<{ challengeToken: string }>(locale, '/admin/auth/sign-in', {
        method: 'POST',
        body: { email: String(form.get('email') ?? '').trim(), password: String(form.get('password') ?? '') },
      });
      if (!res.ok) return setError(res.problem.title);
      setAttempt(0);
      setChallenge(res.data.challengeToken);
    });
  }

  function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = staffCodeOf(new FormData(e.currentTarget));
    void run(async () => {
      setError(null);
      const res = await api(locale, '/admin/auth/mfa/verify', {
        method: 'POST',
        body: { challengeToken: challenge, ...code },
      });
      if (res.ok) return fullLoad(`/${locale}/admin`);
      setError(res.problem.title);
      setAttempt((n) => n + 1);
    });
  }

  const message = error ? <FormMessage kind="error">{error}</FormMessage> : null;
  if (challenge === null)
    return (
      <form key="password" className="mt-6" onSubmit={onPassword} data-testid="staff-password-step">
        <label className={LABEL}>
          {t('email')}
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            maxLength={254}
            className={`mt-1 ${INPUT} text-base`}
          />
        </label>
        <PasswordField
          label={t('password')}
          name="password"
          autoComplete="current-password"
          required
          maxLength={256}
          className="mt-4"
        />
        {message}
        <Button type="submit" className="mt-5 w-full" loading={busy}>
          {t('continue')}
        </Button>
        <p className="mt-4 text-sm">
          <Link href="/admin/forgot-password" className={LINK}>
            {t('forgot')}
          </Link>
        </p>
      </form>
    );
  return (
    <form key="code" className="mt-6" onSubmit={onCode} data-testid="staff-code-step">
      <StaffCodeField attempt={attempt} busy={busy} focus />
      {message}
      <Button type="submit" className="mt-5 w-full" loading={busy}>
        {t('submit')}
      </Button>
      <button
        type="button"
        className={`mt-4 text-sm ${LINK}`}
        disabled={busy}
        onClick={() => {
          setError(null);
          setChallenge(null);
        }}
      >
        {t('startOver')}
      </button>
    </form>
  );
}
