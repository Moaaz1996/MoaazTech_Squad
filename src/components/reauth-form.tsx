'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { reauthBody } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';
import { useSecondFactorEnabled } from './second-factor-state';

const field = 'mt-1 block w-full max-w-xs rounded-control border border-line px-3 py-2';
const primaryButton =
  'rounded-control press bg-brand-gradient-strong px-4 py-2 font-semibold text-on-brand shadow-card hover:shadow-pop disabled:opacity-60';
const secondaryButton =
  'rounded-control press border border-line bg-surface px-4 py-2 font-semibold text-ink hover:border-accent';

/** A re-authentication token from API-007 and when it stops working (5 minutes). */
export interface ReauthGrant {
  token: string;
  expiresAt: number;
}

/** True while a grant from this page can still be sent (with a 30-second margin for the request itself). */
export function grantUsable(grant: ReauthGrant | null): grant is ReauthGrant {
  return grant !== null && grant.expiresAt - Date.now() > 30_000;
}

/**
 * Password and authenticator code before a sensitive action (API-007; ADR-004; CR-007 D-2: creating a Telegram
 * linking code, requesting an export). CR-016 (RULE-088): the password only while the second factor is off. Texts come from the caller's namespace so each screen says what the
 * confirmation is for, in Arabic and English. The code field submits the form by itself at six digits once the
 * password is filled (ENH-002); a wrong code clears and refocuses it (DEF-023).
 */
export function ReauthForm({
  labels,
  onGranted,
  onCancel,
  testId,
}: {
  labels: { title: string; help: string; password: string; code: string; submit: string; cancel: string };
  onGranted: (grant: ReauthGrant) => void | Promise<void>;
  onCancel: () => void;
  testId: string;
}) {
  const locale = useLocale() as Locale;
  const ids = useId();
  const secondFactor = useSecondFactorEnabled(); // CR-016: no code field while the second factor is off
  const tsf = useTranslations('secondFactor');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    const form = new FormData(e.currentTarget);
    setBusy(true);
    try {
      const res = await api<{ reauthToken: string; expiresAt: string }>(locale, '/auth/reauthenticate', {
        method: 'POST',
        body: reauthBody(form, secondFactor),
      });
      if (!res.ok) {
        setError(res.problem.title);
        setAttempt((n) => n + 1);
        return;
      }
      await onGranted({ token: res.data.reauthToken, expiresAt: new Date(res.data.expiresAt).getTime() });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <form
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${ids}-title`}
      onSubmit={(e) => void onSubmit(e)}
      className="mt-4 max-w-lg rounded-control border-2 border-accent bg-surface p-4"
      data-testid={testId}
    >
      <h3 id={`${ids}-title`} className="font-semibold">
        {labels.title}
      </h3>
      <p className="mt-1 text-sm text-mute">{secondFactor ? labels.help : tsf('reauthPasswordOnly')}</p>
      <label className="mt-3 block text-sm font-medium">
        {labels.password}
        <input name="password" type="password" autoComplete="current-password" required className={field} />
      </label>
      {secondFactor ? (
        <label className="mt-3 block text-sm font-medium">
          {labels.code}
          <OneTimeCodeInput key={attempt} busy={busy} focusOnMount={attempt > 0} className={field} />
        </label>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="submit" className={primaryButton} disabled={busy}>
          {labels.submit}
        </button>
        <button type="button" className={secondaryButton} onClick={onCancel}>
          {labels.cancel}
        </button>
      </div>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </form>
  );
}
