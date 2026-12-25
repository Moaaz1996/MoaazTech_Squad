'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { FormMessage } from '../form-message';
import { ConfirmPasswordHint, PasswordReasons, PasswordRulesList, useNewPassword } from '../password-rules';
import { Button } from '../ui/button';
import { PasswordField } from '../ui/password-field';
import { useSingleRun } from './use-single-run';

/** CR-020 C3 (US-135, API-223; RULE-097, RULE-137): the new portal password twice, after the password and code of today. */
export function StaffPasswordForm({
  reauthToken,
  onDone,
  onCancel,
}: {
  reauthToken: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations('admin.security');
  const locale = useLocale() as Locale;
  const ids = useId();
  const fields = useNewPassword();
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [busy, run] = useSingleRun();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!fields.ready) return;
    void run(async () => {
      setError(null);
      setReasons([]);
      const res = await api(locale, '/admin/auth/password', {
        method: 'POST',
        headers: { 'X-Reauth-Token': reauthToken },
        body: { newPassword: fields.password, confirmPassword: fields.confirm },
      });
      if (res.ok) return onDone();
      setReasons(res.problem.reasons ?? []);
      setError(res.problem.title);
    });
  }

  return (
    <form onSubmit={onSubmit} data-testid="staff-new-password">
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
        label={t('repeatPassword')}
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
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      <PasswordReasons reasons={reasons} />
      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="submit" loading={busy} disabled={!fields.ready}>
          {t('savePassword')}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}
