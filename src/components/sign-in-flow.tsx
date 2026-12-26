'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState, type FormEvent } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { BackupCodeInput } from './backup-code-input';
import { FormMessage } from './form-message';
import { useRememberedInvitation } from './invitation-memory';
import { codeOf, type CodeMethod } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';
import { useSecondsUntil } from './reauth-code-field';
import { buttonClasses } from './ui/button';
import { INPUT, LINK } from './ui/field';
import { SECTION_TITLE } from './ui/card';
import { PasswordField } from './ui/password-field';

/** API-002 `SignInChallenge` (CR-017): the password never signs in by itself (RULE-089). */
interface SignInChallenge {
  challengeToken: string;
  methods: CodeMethod[];
  emailCodeSent: boolean;
  emailHint: string;
  codeExpiresAt?: string;
  resendAvailableAt?: string;
}

/** API-120 `EmailCodeSent`: where the code went and when; never the code (RULE-094). */
interface EmailCodeSent {
  sentTo: string;
  expiresAt: string;
  resendAvailableAt: string;
}

interface EmailState {
  /** False when the e-mail could not be sent (EMAIL_CODE_NOT_SENT) or a limit was reached (RULE-090). */
  sent: boolean;
  expiresAt?: string;
  resendAvailableAt?: string;
}

type Step =
  | { kind: 'password' }
  | { kind: 'choose'; challenge: SignInChallenge }
  | { kind: 'code'; challenge: SignInChallenge; method: CodeMethod; email: EmailState };

interface Session {
  user: { uiLanguage: Locale };
}

const input = `mt-1 ${INPUT} text-base`;
const button = `mt-5 w-full ${buttonClasses('primary')} disabled:opacity-60`;
const secondary = `mt-3 w-full ${buttonClasses('secondary')} disabled:opacity-60`;

/**
 * US-001 sign-in (CR-017, RULE-089): password (API-002), then always a 6-digit code (API-003).
 * - Authenticator app off: the code is e-mailed at once (RULE-090); the step says where it went and until when.
 * - Authenticator app on: the owner chooses "E-mail me a code" (API-120) or "Use my app"; nothing is e-mailed
 *   until chosen, and the other way stays one click away.
 *   One of the backup codes works instead of the app code (RULE-136, US-133).
 * "Send a new code" is offered after 60 s (API-120). If the e-mail cannot be sent the step says so (never a
 * password-only fallback). The code is never shown, returned or put in the URL (RULE-094).
 *
 * DEF-023: every step is its own keyed `<form>`, so React never reuses the password step's form or `<input>` for
 * the code step. Only step 1 has credential autocomplete (`username`, `current-password`); the code step holds one
 * one-time-code field and no password. ENH-002: six digits submit the code step by themselves.
 */
export function SignInFlow() {
  const t = useTranslations('signIn');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ti = useTranslations('invitation');
  // CR-020 C2b (US-107): who came from an invitation link goes back to it after signing in.
  const invitation = useRememberedInvitation();
  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Bumped after a wrong code: the code field is mounted again, empty and focused. */
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);
  const resendAt =
    step.kind === 'code' && step.method === 'email' ? (step.email.resendAvailableAt ?? null) : null;
  const wait = useSecondsUntil(resendAt);
  const time = new Intl.DateTimeFormat(intlLocaleOf(locale), { timeStyle: 'short', hourCycle: 'h23' });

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

  function startOver() {
    setError(null);
    setAttempt(0);
    setStep({ kind: 'password' });
  }

  async function onPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    await run(async () => {
      const res = await api<SignInChallenge>(locale, '/auth/sign-in', {
        method: 'POST',
        body: { email: form.get('email'), password: form.get('password') },
      });
      if (!res.ok) return setError(res.problem.title);
      const challenge = res.data;
      setAttempt(0);
      if (challenge.methods.includes('totp')) return setStep({ kind: 'choose', challenge });
      setStep({
        kind: 'code',
        challenge,
        method: 'email',
        email: {
          sent: challenge.emailCodeSent,
          expiresAt: challenge.codeExpiresAt,
          resendAvailableAt: challenge.resendAvailableAt,
        },
      });
    });
  }

  /** API-120: "E-mail me a code" (app on) and "Send a new code". */
  async function emailMe(challenge: SignInChallenge) {
    await run(async () => {
      const res = await api<EmailCodeSent>(locale, '/auth/mfa/email-code', {
        method: 'POST',
        body: { challengeToken: challenge.challengeToken },
      });
      setAttempt((n) => n + 1);
      if (!res.ok) {
        // The sign-in attempt ended (expired or used): start again from the password.
        if (res.status === 401) {
          setStep({ kind: 'password' });
          return setError(res.problem.title);
        }
        setStep({ kind: 'code', challenge, method: 'email', email: { sent: false } });
        return setError(res.problem.title);
      }
      setStep({
        kind: 'code',
        challenge,
        method: 'email',
        email: { sent: true, expiresAt: res.data.expiresAt, resendAvailableAt: res.data.resendAvailableAt },
      });
    });
  }

  function choose(challenge: SignInChallenge, method: 'totp' | 'backup_code') {
    setError(null);
    setAttempt((n) => n + 1);
    setStep({ kind: 'code', challenge, method, email: { sent: false } });
  }

  async function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'code') return;
    const code = codeOf(new FormData(e.currentTarget), step.method);
    await run(async () => {
      const res = await api<Session>(locale, '/auth/mfa/verify', {
        method: 'POST',
        body: { challengeToken: step.challenge.challengeToken, method: step.method, code },
      });
      if (!res.ok) {
        setError(res.problem.title);
        return setAttempt((n) => n + 1);
      }
      const home = `/${res.data.user.uiLanguage}`;
      if (invitation) return router.replace(`${home}/invitations/${invitation.token}`);
      // US-133: after a backup code the page that says how many are left, and where a new phone is set up.
      router.replace(step.method === 'backup_code' ? `${home}/settings#security` : home);
    });
  }

  const message = error ? <FormMessage kind="error">{error}</FormMessage> : null;

  if (step.kind === 'password') {
    return (
      <form key="password" onSubmit={onPassword} className="mt-6" noValidate>
        {invitation ? (
          <FormMessage kind="info">
            {ti('signInIntro', { organization: invitation.organization })}
          </FormMessage>
        ) : null}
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
        <PasswordField
          label={t('password')}
          id="password"
          name="password"
          autoComplete="current-password"
          required
          className="mt-4"
        />
        {message}
        <button type="submit" className={button} disabled={busy}>
          {busy ? t('working') : t('submit')}
        </button>
      </form>
    );
  }

  if (step.kind === 'choose') {
    const { challenge } = step;
    return (
      <section key="choose" className="mt-6" aria-labelledby="choose-title" data-testid="sign-in-choose">
        <h2 id="choose-title" className={SECTION_TITLE}>
          {t('chooseTitle')}
        </h2>
        <p className="mt-1 text-sm text-mute">{t('chooseHelp')}</p>
        <button type="button" className={button} onClick={() => choose(challenge, 'totp')} disabled={busy}>
          {t('useApp')}
        </button>
        <button type="button" className={secondary} onClick={() => void emailMe(challenge)} disabled={busy}>
          {busy ? t('working') : t('emailMe')}
        </button>
        <button
          type="button"
          className={`mt-4 block text-sm ${LINK}`}
          onClick={() => choose(challenge, 'backup_code')}
          disabled={busy}
        >
          {t('useBackup')}
        </button>
        {message}
        <button type="button" className={`mt-4 text-sm ${LINK}`} onClick={startOver} disabled={busy}>
          {t('startOver')}
        </button>
      </section>
    );
  }

  const { challenge, method, email } = step;
  const appOn = challenge.methods.includes('totp');
  const help =
    method === 'totp'
      ? t('appCodeHelp')
      : method === 'backup_code'
        ? t('backupCodeHelp')
        : email.sent && email.expiresAt
          ? t('emailCodeHelp', { hint: challenge.emailHint, time: time.format(new Date(email.expiresAt)) })
          : appOn
            ? t('emailNotSentApp')
            : t('emailNotSent');
  return (
    <form
      key="code"
      onSubmit={onCode}
      className="mt-6"
      aria-labelledby="code-title"
      data-testid="sign-in-code"
    >
      <h2 id="code-title" className={SECTION_TITLE}>
        {t('codeTitle')}
      </h2>
      <p id="code-help" className="mt-1 text-sm text-mute" role="status">
        {help}
      </p>
      <label className="mt-4 block text-sm font-medium" htmlFor="mfa-code">
        {t(method === 'backup_code' ? 'backupCode' : 'code')}
      </label>
      {method === 'backup_code' ? (
        <BackupCodeInput
          key={`backup-${attempt}`}
          id="mfa-code"
          busy={busy}
          focusOnMount
          describedBy="code-help"
          className={input}
        />
      ) : (
        <OneTimeCodeInput
          key={`${method}-${attempt}`}
          id="mfa-code"
          busy={busy}
          focusOnMount
          describedBy="code-help"
          className={input}
        />
      )}
      {message}
      <button type="submit" className={button} disabled={busy}>
        {busy ? t('working') : t('verify')}
      </button>
      <div className="mt-4 flex flex-col items-start gap-2 text-sm">
        {method === 'email' ? (
          <button
            type="button"
            className={LINK}
            onClick={() => void emailMe(challenge)}
            disabled={busy || wait > 0}
            data-testid="sign-in-resend"
          >
            {wait > 0 ? t('resendIn', { seconds: wait }) : t('resend')}
          </button>
        ) : null}
        {appOn && method !== 'totp' ? (
          <button type="button" className={LINK} onClick={() => choose(challenge, 'totp')} disabled={busy}>
            {t('switchToApp')}
          </button>
        ) : null}
        {method !== 'email' ? (
          <button type="button" className={LINK} onClick={() => void emailMe(challenge)} disabled={busy}>
            {t('switchToEmail')}
          </button>
        ) : null}
        {appOn && method !== 'backup_code' ? (
          <button
            type="button"
            className={LINK}
            onClick={() => choose(challenge, 'backup_code')}
            disabled={busy}
          >
            {t('useBackup')}
          </button>
        ) : null}
        <button type="button" className={LINK} onClick={startOver} disabled={busy}>
          {t('startOver')}
        </button>
      </div>
    </form>
  );
}
