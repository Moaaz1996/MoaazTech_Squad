'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import QRCode from 'qrcode';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { toSubmittedCode } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';
import { buttonClasses } from './ui/button';
import { CARD, SectionTitle } from './ui/card';
import { CHECK, HINT, INPUT, LABEL } from './ui/field';
import { Toggle } from './ui/toggle';

type Step =
  | { kind: 'idle' }
  | { kind: 'off' }
  | { kind: 'on-password' }
  | { kind: 'on-enroll'; challengeToken: string; factorId: string; otpauthUri: string; secret: string }
  | { kind: 'on-recovery'; codes: string[] };

const field = `mt-1 max-w-xs ${INPUT}`;

/**
 * CR-016 Settings → Sign-in security (US-096, UC-025, FR-112, RULE-088). A switch shows the server's setting; using
 * it never changes anything by itself, it opens the flow:
 * - **Turn off** (API-117): the risk warning, which must be accepted, then the password and a current 6-digit code
 *   (no recovery code, Q-13). The code field submits by itself only once the warning is accepted and the password is
 *   filled (the form must be valid, ENH-002).
 * - **Turn on** (API-118, API-119): the password, then the QR code and key, the first code, and the 10 new recovery
 *   codes shown once. Leaving before the first code keeps the setting off (EC-106).
 * After a change the signed-in shell is rendered again (`router.refresh()`), so every re-authentication form knows
 * whether to ask for a code.
 */
export function SecondFactorSettings({ initialEnabled }: { initialEnabled: boolean }) {
  const t = useTranslations('secondFactor');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** The QR image of the enrolment it was drawn for (a new attempt never shows an old picture). */
  const [qr, setQr] = useState<{ uri: string; data: string } | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    if (step.kind !== 'on-enroll') return;
    const uri = step.otpauthUri;
    QRCode.toDataURL(uri, { margin: 1, width: 200 }).then(
      (data) => setQr({ uri, data }),
      () => setQr(null),
    );
  }, [step]);

  async function run(fn: () => Promise<void>) {
    if (inFlight.current) return; // no second submit while the first runs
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

  function refused(message: string) {
    setError(message);
    setAttempt((n) => n + 1); // the code field is cleared and focused again (DEF-023)
  }

  function open(next: Step) {
    setError(null);
    setDone(null);
    setAttempt(0);
    setStep(next);
  }

  async function onTurnOff(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    await run(async () => {
      const res = await api<{ secondFactorEnabled: boolean }>(locale, '/auth/mfa/disable', {
        method: 'POST',
        body: { password: form.get('password'), code: toSubmittedCode(String(form.get('otp') ?? '')) },
      });
      if (!res.ok) {
        if (res.status === 409) {
          setEnabled(false);
          setStep({ kind: 'idle' });
          router.refresh();
        }
        return refused(res.problem.title);
      }
      setEnabled(res.data.secondFactorEnabled);
      setStep({ kind: 'idle' });
      setDone(t('doneOff'));
      router.refresh();
    });
  }

  async function onTurnOnPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    await run(async () => {
      const res = await api<{ challengeToken: string; factorId: string; otpauthUri: string }>(
        locale,
        '/auth/mfa/enable',
        { method: 'POST', body: { password: form.get('password') } },
      );
      if (!res.ok) {
        if (res.status === 409) {
          setEnabled(true);
          setStep({ kind: 'idle' });
          router.refresh();
        }
        return setError(res.problem.title);
      }
      setAttempt(0);
      // The manual-entry key, for people who cannot scan the QR code (same as the sign-in enrolment step).
      const secret = new URL(res.data.otpauthUri).searchParams.get('secret') ?? '';
      setStep({ kind: 'on-enroll', ...res.data, secret });
    });
  }

  async function onTurnOnCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'on-enroll') return;
    const code = toSubmittedCode(String(new FormData(e.currentTarget).get('otp') ?? ''));
    await run(async () => {
      const res = await api<{ recoveryCodes: string[] }>(locale, '/auth/mfa/enable/confirm', {
        method: 'POST',
        body: { challengeToken: step.challengeToken, factorId: step.factorId, code },
      });
      if (!res.ok) return refused(res.problem.title);
      setEnabled(true);
      setStep({ kind: 'on-recovery', codes: res.data.recoveryCodes });
      router.refresh();
    });
  }

  const message = error ? <FormMessage kind="error">{error}</FormMessage> : null;
  const actions = (submit: string) => (
    <div className="mt-4 flex flex-wrap gap-3">
      <button
        type="submit"
        className={buttonClasses(step.kind === 'off' ? 'danger-solid' : 'primary')}
        disabled={busy}
      >
        {busy ? t('working') : submit}
      </button>
      <button
        type="button"
        className={buttonClasses('secondary')}
        onClick={() => open({ kind: 'idle' })}
        disabled={busy}
      >
        {t('cancel')}
      </button>
    </div>
  );

  return (
    <section
      id="security"
      aria-labelledby={`${ids}-title`}
      className={`${CARD} mt-6 scroll-mt-6 p-4 sm:p-5`}
      data-testid="second-factor"
    >
      <SectionTitle id={`${ids}-title`}>{t('title')}</SectionTitle>
      <Toggle
        id={`${ids}-switch`}
        className="mt-4"
        label={t('switchLabel')}
        hint={enabled ? t('stateOn') : t('stateOff')}
        checked={enabled}
        disabled={busy || step.kind === 'on-recovery'}
        // The switch only opens the flow; the setting changes when the server says so.
        onChange={() => open(enabled ? { kind: 'off' } : { kind: 'on-password' })}
        data-testid="second-factor-switch"
      />
      {done ? <FormMessage kind="success">{done}</FormMessage> : null}

      {step.kind === 'off' ? (
        <form
          key="off"
          onSubmit={(e) => void onTurnOff(e)}
          className="mt-4 rounded-control border-2 border-err/60 bg-surface p-4"
          aria-labelledby={`${ids}-warn-title`}
          aria-describedby={`${ids}-warn`}
          data-testid="second-factor-off"
        >
          <h3 id={`${ids}-warn-title`} className="font-semibold">
            {t('warningTitle')}
          </h3>
          <p id={`${ids}-warn`} className="mt-2 rounded-control bg-err-bg p-3 text-sm text-err">
            {t('warning')}
          </p>
          <label className="mt-3 flex items-start gap-2 text-sm font-medium">
            <input
              {...nonCredentialInputProps}
              type="checkbox"
              name="accept"
              required
              className={`mt-0.5 ${CHECK}`}
            />
            <span>{t('warningAccept')}</span>
          </label>
          <p className={HINT}>{t('offHelp')}</p>
          <label className={`mt-3 ${LABEL}`} htmlFor={`${ids}-off-password`}>
            {t('password')}
          </label>
          <input
            id={`${ids}-off-password`}
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className={field}
          />
          <label className={`mt-3 ${LABEL}`} htmlFor={`${ids}-off-code`}>
            {t('code')}
          </label>
          <OneTimeCodeInput
            key={attempt}
            id={`${ids}-off-code`}
            mode="totp"
            busy={busy}
            focusOnMount={attempt > 0}
            className={field}
          />
          {message}
          {actions(t('confirmOff'))}
        </form>
      ) : null}

      {step.kind === 'on-password' ? (
        <form
          key="on-password"
          onSubmit={(e) => void onTurnOnPassword(e)}
          className="mt-4 rounded-control border-2 border-accent bg-surface p-4"
          aria-labelledby={`${ids}-on-title`}
          data-testid="second-factor-on"
        >
          <h3 id={`${ids}-on-title`} className="font-semibold">
            {t('turnOn')}
          </h3>
          <p className={HINT}>{t('onHelp')}</p>
          <label className={`mt-3 ${LABEL}`} htmlFor={`${ids}-on-password`}>
            {t('password')}
          </label>
          <input
            id={`${ids}-on-password`}
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className={field}
          />
          {message}
          {actions(t('continue'))}
        </form>
      ) : null}

      {step.kind === 'on-enroll' ? (
        <form
          key="on-enroll"
          onSubmit={(e) => void onTurnOnCode(e)}
          className="mt-4 rounded-control border-2 border-accent bg-surface p-4"
          aria-labelledby={`${ids}-enroll-title`}
          data-testid="second-factor-enroll"
        >
          <h3 id={`${ids}-enroll-title`} className="font-semibold">
            {t('enrollTitle')}
          </h3>
          <p className={HINT}>{t('enrollHelp')}</p>
          {qr?.uri === step.otpauthUri ? (
            // eslint-disable-next-line @next/next/no-img-element -- data: URL generated in the browser
            <img
              src={qr.data}
              alt={t('qrAlt')}
              width={200}
              height={200}
              className="mt-4 rounded-card border border-line"
            />
          ) : null}
          <p className="mt-3 text-sm">
            {t('manualKey')}:{' '}
            <bdi dir="ltr" className="font-mono break-all" data-testid="second-factor-secret">
              {step.secret}
            </bdi>
          </p>
          <label className={`mt-3 ${LABEL}`} htmlFor={`${ids}-enroll-code`}>
            {t('code')}
          </label>
          <OneTimeCodeInput
            key={attempt}
            id={`${ids}-enroll-code`}
            mode="totp"
            busy={busy}
            focusOnMount
            className={field}
          />
          {message}
          {actions(t('confirmOn'))}
        </form>
      ) : null}

      {step.kind === 'on-recovery' ? (
        <div className="mt-4" aria-labelledby={`${ids}-recovery-title`} role="region">
          <FormMessage kind="success">{t('doneOn')}</FormMessage>
          <h3 id={`${ids}-recovery-title`} className="mt-4 font-semibold">
            {t('recoveryTitle')}
          </h3>
          <p className={HINT}>{t('recoveryHelp')}</p>
          <ul
            className="mt-3 grid max-w-sm grid-cols-2 gap-2 font-mono"
            dir="ltr"
            data-testid="second-factor-recovery-codes"
          >
            {step.codes.map((code) => (
              <li
                key={code}
                className="rounded-chip border border-line bg-surface-2 px-2 py-1.5 text-center tabular-nums"
              >
                {code}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className={`mt-4 ${buttonClasses('primary')}`}
            onClick={() => open({ kind: 'idle' })}
          >
            {t('recoveryDone')}
          </button>
        </div>
      ) : null}
    </section>
  );
}
