'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { useAuthenticatorEnabled } from './authenticator-state';
import { BackupCodeInput } from './backup-code-input';
import { nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import type { CodeMethod } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';
import { buttonClasses } from './ui/button';
import { LINK } from './ui/field';

interface EmailCodeSent {
  sentTo: string;
  expiresAt: string;
  resendAvailableAt: string;
}

const LABELS = { email: 'emailCode', totp: 'appCode', backup_code: 'backupCode' } as const;

/** Seconds until `at` (never negative), refreshed every second while it counts down. */
export function useSecondsUntil(at: string | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!at) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [at]);
  return at ? Math.max(0, Math.ceil((new Date(at).getTime() - now) / 1000)) : 0;
}

/**
 * The code part of every re-authentication form (CR-017 RULE-089, TC-333): the password alone never confirms a
 * sensitive action. "E-mail me a code" asks API-121 (`purpose: reauthenticate`) to e-mail a code, which is never
 * shown or returned here (RULE-094); with the authenticator app on, "Use my app" is offered too and nothing is
 * e-mailed until the owner chooses. Adds a hidden `method` and the shared `otp` field to the caller's form;
 * `reauthBody(form)` (one-time-code.ts) builds API-007's body and is `null` until a method is chosen.
 * `attempt` is the caller's wrong-answer counter: a new value clears and refocuses the code field (DEF-023).
 */
export function ReauthCodeField({
  attempt,
  busy,
  className,
}: {
  attempt: number;
  busy: boolean;
  className?: string;
}) {
  const t = useTranslations('reauthCode');
  const locale = useLocale() as Locale;
  const appOn = useAuthenticatorEnabled();
  const ids = useId();
  const [method, setMethod] = useState<CodeMethod | null>(null);
  const [sent, setSent] = useState<EmailCodeSent | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const wait = useSecondsUntil(sent?.resendAvailableAt ?? null);
  const time = new Intl.DateTimeFormat(intlLocaleOf(locale), { timeStyle: 'short', hourCycle: 'h23' });

  async function emailMe() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      const res = await api<EmailCodeSent>(locale, '/auth/email-code', {
        method: 'POST',
        body: { purpose: 'reauthenticate' },
      });
      if (!res.ok) {
        setError(res.problem.title);
        return;
      }
      setSent(res.data);
      setMethod('email');
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  const choice = (
    <div className="mt-3 flex flex-wrap gap-3">
      <button
        type="button"
        className={buttonClasses('secondary')}
        onClick={() => void emailMe()}
        disabled={busy || sending}
        data-testid="reauth-email-me"
      >
        {t('emailMe')}
      </button>
      {appOn ? (
        <button
          type="button"
          className={buttonClasses('secondary')}
          onClick={() => {
            setError(null);
            setMethod('totp');
          }}
          disabled={busy || sending}
          data-testid="reauth-use-app"
        >
          {t('useApp')}
        </button>
      ) : null}
    </div>
  );

  return (
    <div className="mt-3" data-testid="reauth-code">
      {method === null ? (
        <>
          <p className="text-sm text-mute">{t('chooseHelp')}</p>
          {choice}
        </>
      ) : (
        <>
          <input {...nonCredentialInputProps} type="hidden" name="method" value={method} />
          {method === 'email' && sent ? (
            <p id={`${ids}-sent`} className="text-sm text-mute" role="status">
              {t('sent', { hint: sent.sentTo, time: time.format(new Date(sent.expiresAt)) })}
            </p>
          ) : null}
          <label className="mt-2 block text-sm font-medium" htmlFor={`${ids}-code`}>
            {t(LABELS[method])}
          </label>
          {method === 'backup_code' ? (
            <BackupCodeInput
              key={`backup-${attempt}`}
              id={`${ids}-code`}
              busy={busy}
              focusOnMount
              className={className ?? ''}
            />
          ) : (
            <OneTimeCodeInput
              key={`${method}-${attempt}-${sent?.expiresAt ?? ''}`}
              id={`${ids}-code`}
              busy={busy}
              focusOnMount
              describedBy={method === 'email' && sent ? `${ids}-sent` : undefined}
              className={className}
            />
          )}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {method === 'email' ? (
              <button
                type="button"
                className={LINK}
                onClick={() => void emailMe()}
                disabled={busy || sending || wait > 0}
                data-testid="reauth-resend"
              >
                {wait > 0 ? t('resendIn', { seconds: wait }) : t('resend')}
              </button>
            ) : (
              <button
                type="button"
                className={LINK}
                onClick={() => void emailMe()}
                disabled={busy || sending}
              >
                {t('emailMe')}
              </button>
            )}
            {method !== 'totp' && appOn ? (
              <button type="button" className={LINK} onClick={() => setMethod('totp')} disabled={busy}>
                {t('useApp')}
              </button>
            ) : null}
            {method !== 'backup_code' && appOn ? (
              <button type="button" className={LINK} onClick={() => setMethod('backup_code')} disabled={busy}>
                {t('useBackup')}
              </button>
            ) : null}
          </div>
        </>
      )}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </div>
  );
}
