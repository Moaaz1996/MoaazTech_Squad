'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState, type FormEvent } from 'react';

import { organizationNameProblem } from '@/lib/account-name';
import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { isValidTimeZone } from '@/lib/time/zones';

import { AccountTypeFields, type AccountChoice } from './account-type-fields';
import { api } from './api-client';
import { nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { forgetInvitation, useRememberedInvitation } from './invitation-memory';
import { toSubmittedCode } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';
import { ConfirmPasswordHint, PasswordReasons, PasswordRulesList, useNewPassword } from './password-rules';
import { useSecondsUntil } from './reauth-code-field';
import { Turnstile, type TurnstileHandle } from './turnstile';
import { buttonClasses } from './ui/button';
import { SECTION_TITLE } from './ui/card';
import { INPUT, LABEL, LINK } from './ui/field';

const RESEND_MS = 60_000;
const input = `mt-1 ${INPUT} text-base`;
const button = `mt-5 w-full ${buttonClasses('primary')} disabled:opacity-60`;

/** The device's time zone, when the server will know it too; otherwise the server's default is used. */
function deviceTimeZone(): string | undefined {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && isValidTimeZone(zone) ? zone : undefined;
}

/**
 * CR-020 C2 (US-103, FR-119; RULE-097, RULE-101, RULE-090; ADR-039 §1): the free sign-up. The form (API-130), then the
 * 6-digit code e-mailed to the address (API-131), which creates the account and signs in. "Send a new code" sends the
 * form again, so the values stay in this page's memory until the code is accepted. The page says the same for every
 * address (EC-170). CR-020 C2b (US-107, RULE-108): who came from an invitation link chooses no account type; the login
 * joins that organization.
 */
export function SignUpFlow({ siteKey, action }: { siteKey: string; action: string }) {
  const t = useTranslations('signUp');
  const tn = useTranslations('newAccount');
  const ti = useTranslations('invitation');
  const invitation = useRememberedInvitation();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [email, setEmail] = useState('');
  const [type, setType] = useState<AccountChoice>('individual');
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [botToken, setBotToken] = useState<string | null>(null);
  const [code, setCode] = useState<{ token: string; sentTo: string; resendAt: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const bot = useRef<TurnstileHandle>(null);
  const fields = useNewPassword();
  const wait = useSecondsUntil(code?.resendAt ?? null);

  async function run(fn: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    setReasons([]);
    try {
      await fn();
    } catch {
      setError(t('offline'));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  /** API-130, from the form and from "Send a new code". */
  const send = () =>
    run(async () => {
      const res = await api<{ signUpToken: string; codeSentTo: string }>(locale, '/auth/sign-up', {
        method: 'POST',
        body: {
          email,
          password: fields.password,
          ...(invitation
            ? { invitationToken: invitation.token }
            : { accountType: type, ...(type === 'organization' ? { organizationName: name } : {}) }),
          uiLanguage: locale,
          timeZone: deviceTimeZone(),
          acceptTerms: true,
          botToken,
        },
      });
      bot.current?.reset(); // the token was used, whatever the answer
      if (!res.ok) {
        const invalid = res.problem.errors?.map((e) => e.field) ?? [];
        if (invalid.includes('organizationName')) setNameError(tn('nameInvalid'));
        if (res.problem.code === 'PASSWORD_TOO_WEAK') setReasons(res.problem.reasons ?? []);
        return setError(
          invalid.includes('email')
            ? t('emailInvalid')
            : res.problem.code === 'INVITATION_EMAIL_MISMATCH'
              ? (res.problem.detail ?? res.problem.title) // names the masked address
              : res.problem.title,
        );
      }
      setAttempt((n) => n + 1);
      setCode({
        token: res.data.signUpToken,
        sentTo: res.data.codeSentTo,
        resendAt: new Date(Date.now() + RESEND_MS).toISOString(),
      });
    });

  function onForm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const problem = !invitation && type === 'organization' ? organizationNameProblem(name) : null;
    setNameError(problem ? tn('nameInvalid') : null);
    if (problem) return;
    if (!accepted) return setError(t('acceptFirst'));
    void send();
  }

  async function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!code) return;
    const typed = toSubmittedCode(String(new FormData(e.currentTarget).get('otp') ?? ''));
    await run(async () => {
      const res = await api(locale, '/auth/sign-up/verify', {
        method: 'POST',
        body: { signUpToken: code.token, code: typed },
      });
      if (!res.ok) {
        setError(res.problem.title);
        return setAttempt((n) => n + 1);
      }
      fields.reset();
      forgetInvitation();
      router.replace(`/${locale}`);
    });
  }

  const check = (
    <Turnstile
      ref={bot}
      siteKey={siteKey}
      action={action}
      language={locale}
      onToken={setBotToken}
      onUnavailable={() => setError(t('botUnavailable'))}
    />
  );
  const message = error ? <FormMessage kind="error">{error}</FormMessage> : null;

  if (code) {
    return (
      <>
        <form
          key="code"
          onSubmit={onCode}
          className="mt-6"
          aria-labelledby={`${ids}-code-title`}
          data-testid="sign-up-code"
        >
          <h2 id={`${ids}-code-title`} className={SECTION_TITLE}>
            {t('codeTitle')}
          </h2>
          <p id={`${ids}-code-help`} className="mt-1 text-sm text-mute" role="status">
            {t('codeHelp', { hint: code.sentTo })}
          </p>
          <label className={`mt-4 ${LABEL}`} htmlFor={`${ids}-code`}>
            {t('code')}
          </label>
          <OneTimeCodeInput
            key={attempt}
            id={`${ids}-code`}
            busy={busy}
            focusOnMount
            describedBy={`${ids}-code-help`}
            className={input}
          />
          {message}
          <button type="submit" className={button} disabled={busy}>
            {busy ? t('working') : t('finish')}
          </button>
        </form>
        {check}
        <div className="mt-4 flex flex-col items-start gap-2 text-sm">
          <button
            type="button"
            className={LINK}
            onClick={() => void send()}
            disabled={busy || wait > 0 || !botToken}
            data-testid="sign-up-resend"
          >
            {wait > 0 ? t('resendIn', { seconds: wait }) : t('resend')}
          </button>
          <button
            type="button"
            className={LINK}
            disabled={busy}
            onClick={() => {
              setError(null);
              setCode(null);
            }}
          >
            {t('change')}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <form key="form" onSubmit={onForm} className="mt-6" noValidate data-testid="sign-up-form">
        {invitation ? (
          <div data-testid="sign-up-invited">
            <FormMessage kind="info">
              {ti('signUpIntro', { organization: invitation.organization })}
            </FormMessage>
            <button type="button" className={`mt-2 text-sm ${LINK}`} onClick={forgetInvitation}>
              {ti('ownAccount')}
            </button>
          </div>
        ) : (
          <AccountTypeFields
            type={type}
            onType={setType}
            name={name}
            onName={(value) => {
              setName(value);
              setNameError(null);
            }}
            error={nameError}
          />
        )}
        <label className={`mt-4 ${LABEL}`} htmlFor={`${ids}-email`}>
          {t('email')}
        </label>
        <input
          id={`${ids}-email`}
          name="email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={input}
          dir="ltr"
        />
        <label className={`mt-4 ${LABEL}`} htmlFor={`${ids}-new`}>
          {t('password')}
        </label>
        <input
          id={`${ids}-new`}
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          value={fields.password}
          onChange={(e) => fields.onPassword(e.target.value)}
          aria-describedby={`${ids}-rules`}
          className={input}
        />
        <PasswordRulesList id={`${ids}-rules`} password={fields.password} />
        <label className={`mt-4 ${LABEL}`} htmlFor={`${ids}-confirm`}>
          {t('confirm')}
        </label>
        <input
          id={`${ids}-confirm`}
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          value={fields.confirm}
          onChange={(e) => fields.onConfirm(e.target.value)}
          aria-describedby={`${ids}-hint`}
          className={input}
        />
        <ConfirmPasswordHint
          id={`${ids}-hint`}
          password={fields.password}
          confirm={fields.confirm}
          touched={fields.confirmTouched}
        />
        <label className="mt-3 flex items-start gap-2.5 text-sm">
          <input
            {...nonCredentialInputProps}
            type="checkbox"
            name="acceptTerms"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            className="mt-1 size-4 accent-accent"
          />
          <span>
            {t.rich('accept', {
              terms: (chunks) => (
                <Link href="/terms" target="_blank" className={LINK}>
                  {chunks}
                </Link>
              ),
              privacy: (chunks) => (
                <Link href="/privacy" target="_blank" className={LINK}>
                  {chunks}
                </Link>
              ),
            })}
          </span>
        </label>
        {check}
        <PasswordReasons reasons={reasons} />
        {message}
        <button type="submit" className={button} disabled={busy || !fields.ready || !botToken || !email}>
          {busy ? t('working') : t('submit')}
        </button>
      </form>
    </>
  );
}
