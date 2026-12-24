'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { INPUT, LABEL } from '../ui/field';
import { StaffCodeField, staffCodeOf } from './staff-code-field';
import { useSingleRun } from './use-single-run';

/**
 * Password and app code (or a backup code) once more before a sensitive step (API-201). `onConfirmed` gets the token for the
 * `X-Reauth-Token` header; what it returns is shown as an error.
 */
export function StaffReauthForm({
  onConfirmed,
  onCancel,
  className = '',
}: {
  onConfirmed: (reauthToken: string) => Promise<string | undefined>;
  onCancel: () => void;
  className?: string;
}) {
  const t = useTranslations('admin.security');
  const locale = useLocale() as Locale;
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, run] = useSingleRun();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void run(async () => {
      setError(null);
      const proof = await api<{ reauthToken: string }>(locale, '/admin/auth/reauthenticate', {
        method: 'POST',
        body: { password: String(form.get('password') ?? ''), ...staffCodeOf(form) },
      });
      const failed = proof.ok ? await onConfirmed(proof.data.reauthToken) : proof.problem.title;
      if (!failed) return;
      setError(failed);
      setAttempt((n) => n + 1);
    });
  }

  return (
    <form className={className} onSubmit={onSubmit} data-testid="staff-reauth">
      <label className={LABEL}>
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
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}
