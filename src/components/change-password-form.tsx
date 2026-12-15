'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState, type FormEvent } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { api, type Problem } from './api-client';
import { FormMessage } from './form-message';
import { toSubmittedCode, type CodeMethod } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';
import { useSecondsUntil } from './reauth-code-field';
import { buttonClasses } from './ui/button';
import { HINT, INPUT, LABEL, LINK } from './ui/field';

/** API-122 `PasswordChangeChallenge` (CR-017): never holds a code (RULE-094). */
interface PasswordChangeChallenge {
  changeToken: string;
  methods: CodeMethod[];
  emailCodeSent: boolean;
  emailHint?: string;
  codeExpiresAt?: string;
  resendAvailableAt?: string;
  expiresAt: string;
  warnings?: string[];
}

interface EmailCodeSent {
  sentTo: string;
  expiresAt: string;
  resendAvailableAt: string;
}

type Step =
  | { kind: 'check' }
  | { kind: 'choose'; challenge: PasswordChangeChallenge }
  | { kind: 'code'; challenge: PasswordChangeChallenge; method: CodeMethod; email: EmailCodeSent | null };

const field = `mt-1 max-w-sm ${INPUT}`;

/** PASSWORD_TOO_WEAK reasons the screen explains (openapi.yaml `Problem.reasons`). */
const REASONS = ['too_short', 'too_long', 'same_as_current', 'found_in_breach'] as const;

/**
 * CR-017 Settings → Security → Change password (US-099, FR-115, RULE-092; owner decision Q-15), also the forced
 * change screen of RULE-096 (`forced`). In the owner's order: current password, new password, new password again
 * → the browser compares the two new values, the server checks the current one and the policy (API-122) → **then**
 * a code: e-mailed at once when the authenticator app is off, or the owner chooses "E-mail me a code" (API-121) or
 * "Use my app" → the code confirms (API-124). Every session ends, this one too (Q-16), and the sign-in page opens.
 * The new password stays in this component until the confirmation (API-124 sends it again, bound to step 1).
 * The code is never shown or returned (RULE-094).
 */
export function ChangePasswordForm({ forced = false }: { forced?: boolean }) {
  const t = useTranslations('changePassword');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [step, setStep] = useState<Step>({ kind: 'check' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [warning, setWarning] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const newPassword = useRef('');
  const inFlight = useRef(false);
  const time = new Intl.DateTimeFormat(intlLocaleOf(locale), { timeStyle: 'short', hourCycle: 'h23' });
  const resendAt = step.kind === 'code' && step.email ? step.email.resendAvailableAt : null;
  const wait = useSecondsUntil(resendAt);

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
    newPassword.current = '';
    setReasons([]);
    setWarning(null);
    setStep({ kind: 'check' });
    setError(message);
  }

  function showProblem(problem: Problem) {
    if (problem.code === 'PASSWORD_TOO_WEAK') {
      setReasons((problem.reasons ?? []).filter((r) => (REASONS as readonly string[]).includes(r)));
      setError(problem.title);
      return;
    }
    setError(problem.title);
  }

  async function onCheck(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const current = String(form.get('currentPassword') ?? '');
    const next = String(form.get('newPassword') ?? '');
    const again = String(form.get('confirmPassword') ?? '');
    setReasons([]);
    setWarning(null);
    if (next !== again) {
      setError(t('mismatch'));
      return;
    }
    await run(async () => {
      const res = await api<PasswordChangeChallenge>(locale, '/auth/password', {
        method: 'POST',
        body: { currentPassword: current, newPassword: next },
      });
      if (!res.ok) return showProblem(res.problem);
      newPassword.current = next;
      const challenge = res.data;
      if (challenge.warnings?.includes('leaked_password_check_unavailable'))
        setWarning(t('leakedUnavailable'));
      if (challenge.methods.includes('totp') && !challenge.emailCodeSent) {
        setStep({ kind: 'choose', challenge });
        return;
      }
      setStep({
        kind: 'code',
        challenge,
        method: 'email',
        email:
          challenge.emailCodeSent && challenge.codeExpiresAt && challenge.resendAvailableAt
            ? {
                sentTo: challenge.emailHint ?? '',
                expiresAt: challenge.codeExpiresAt,
                resendAvailableAt: challenge.resendAvailableAt,
              }
            : null,
      });
    });
  }

  async function emailMe(challenge: PasswordChangeChallenge) {
    await run(async () => {
      const res = await api<EmailCodeSent>(locale, '/auth/email-code', {
        method: 'POST',
        body: { purpose: 'change_password', changeToken: challenge.changeToken },
      });
      if (!res.ok) {
        if (res.status === 409) return startAgain(t('expired'));
        return setError(res.problem.title);
      }
      setStep({ kind: 'code', challenge, method: 'email', email: res.data });
    });
  }

  async function onConfirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'code') return;
    const code = toSubmittedCode(String(new FormData(e.currentTarget).get('otp') ?? ''));
    await run(async () => {
      const res = await api<{ signedOut: true }>(locale, '/auth/password/confirm', {
        method: 'POST',
        body: {
          changeToken: step.challenge.changeToken,
          method: step.method,
          code,
          newPassword: newPassword.current,
        },
      });
      if (!res.ok) {
        if (res.status === 409) return startAgain(t('expired'));
        if (res.problem.code === 'PASSWORD_TOO_WEAK') {
          startAgain();
          return showProblem(res.problem);
        }
        setError(res.problem.title);
        return setAttempt((n) => n + 1); // the code field is cleared and focused again (DEF-023)
      }
      newPassword.current = '';
      // Every session ended, this one too (the cookie is cleared): the sign-in page with its notice.
      router.replace(`/${locale}/sign-in?changed=1`);
      router.refresh();
    });
  }

  const reasonList =
    reasons.length > 0 ? (
      <ul className="mt-2 list-inside list-disc text-sm text-err" data-testid="password-reasons">
        {reasons.map((r) => (
          <li key={r}>{t(`reason_${r}` as 'reason_too_short')}</li>
        ))}
      </ul>
    ) : null;

  return (
    <div data-testid="change-password">
      <p className={HINT}>{forced ? t('forcedBody') : t('help')}</p>
      {warning ? <FormMessage kind="success">{warning}</FormMessage> : null}

      {step.kind === 'check' ? (
        <form
          key="check"
          onSubmit={(e) => void onCheck(e)}
          className="mt-4"
          data-testid="change-password-check"
        >
          <label className={LABEL}>
            {t('current')}
            <input
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              maxLength={256}
              className={field}
            />
          </label>
          <label className={`mt-3 ${LABEL}`}>
            {t('new')}
            <input
              name="newPassword"
              type="password"
              autoComplete="new-password"
              required
              aria-describedby={`${ids}-rules`}
              className={field}
            />
          </label>
          <p id={`${ids}-rules`} className={HINT}>
            {t('rules')}
          </p>
          <label className={`mt-3 ${LABEL}`}>
            {t('confirm')}
            <input
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              className={field}
            />
          </label>
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          {reasonList}
          <button type="submit" className={`mt-4 ${buttonClasses('primary')}`} disabled={busy}>
            {busy ? t('working') : t('submit')}
          </button>
        </form>
      ) : null}

      {step.kind === 'choose' ? (
        <div className="mt-4" data-testid="change-password-choose">
          <h3 className="font-semibold">{t('chooseTitle')}</h3>
          <p className={HINT}>{t('chooseHelp')}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              className={buttonClasses('secondary')}
              onClick={() => void emailMe(step.challenge)}
              disabled={busy}
              data-testid="change-password-email-me"
            >
              {t('emailMe')}
            </button>
            <button
              type="button"
              className={buttonClasses('secondary')}
              onClick={() =>
                setStep({ kind: 'code', challenge: step.challenge, method: 'totp', email: null })
              }
              disabled={busy}
              data-testid="change-password-use-app"
            >
              {t('useApp')}
            </button>
          </div>
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <button
            type="button"
            className={`mt-3 text-sm ${LINK}`}
            onClick={() => startAgain()}
            disabled={busy}
          >
            {t('startOver')}
          </button>
        </div>
      ) : null}

      {step.kind === 'code' ? (
        <form
          key={`code-${step.method}`}
          onSubmit={(e) => void onConfirm(e)}
          className="mt-4"
          aria-labelledby={`${ids}-code-title`}
          data-testid="change-password-code"
        >
          <h3 id={`${ids}-code-title`} className="font-semibold">
            {t('codeTitle')}
          </h3>
          <p id={`${ids}-code-help`} className={HINT} role="status">
            {step.method === 'totp'
              ? t('appCodeHelp')
              : step.email
                ? t('emailCodeHelp', {
                    hint: step.email.sentTo,
                    time: time.format(new Date(step.email.expiresAt)),
                  })
                : t('emailNotSent')}
          </p>
          <label className={`mt-3 ${LABEL}`} htmlFor={`${ids}-code`}>
            {t('code')}
          </label>
          <OneTimeCodeInput
            key={`${step.method}-${attempt}-${step.email?.expiresAt ?? ''}`}
            id={`${ids}-code`}
            busy={busy}
            focusOnMount
            describedBy={`${ids}-code-help`}
            className={field}
          />
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {step.method === 'email' ? (
              <button
                type="button"
                className={LINK}
                onClick={() => void emailMe(step.challenge)}
                disabled={busy || wait > 0}
                data-testid="change-password-resend"
              >
                {wait > 0 ? t('resendIn', { seconds: wait }) : t('resend')}
              </button>
            ) : (
              <button
                type="button"
                className={LINK}
                onClick={() => void emailMe(step.challenge)}
                disabled={busy}
              >
                {t('switchToEmail')}
              </button>
            )}
            {step.method === 'email' && step.challenge.methods.includes('totp') ? (
              <button
                type="button"
                className={LINK}
                onClick={() => setStep({ ...step, method: 'totp' })}
                disabled={busy}
              >
                {t('switchToApp')}
              </button>
            ) : null}
            <button type="button" className={LINK} onClick={() => startAgain()} disabled={busy}>
              {t('startOver')}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
