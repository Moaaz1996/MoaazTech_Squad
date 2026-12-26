'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import QRCode from 'qrcode';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { BackupCodeSettings, type BackupCodesLeft } from './backup-code-settings';
import { BackupCodesOnce, type BackupCodeSet } from './backup-codes';
import { FormMessage } from './form-message';
import { toSubmittedCode } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';
import { buttonClasses } from './ui/button';
import { CARD, SectionTitle } from './ui/card';
import { HINT, INPUT, LABEL } from './ui/field';
import { Toggle } from './ui/toggle';

type Step =
  | { kind: 'idle' }
  | { kind: 'codes'; set: BackupCodeSet }
  | { kind: 'on-enroll'; challengeToken: string; factorId: string; otpauthUri: string; secret: string };

const field = `mt-1 max-w-xs ${INPUT}`;

/**
 * CR-017 Settings → Sign-in security (US-096, UC-025, FR-112, RULE-091). The e-mailed code always protects every
 * sign-in and confirmation; this switch only adds the authenticator app as a second way to get the code.
 * - **On** (API-118, API-119): no password, no code. A new QR code and key every time (old factors are removed by
 *   the server, SEC-020); the first app code confirms it. Until then the app stays off (EC-106). Five wrong codes
 *   cancel the set-up (409) and the switch must be used again for a new QR code.
 * - **Off** (API-117): no password, no code, no warning; the server writes an activity entry only (Q-12).
 * - **Backup codes** (RULE-136, US-133): 10 shown once when the app is on, or after "Create new codes"; then only how
 *   many are left.
 * After a change the signed-in shell is rendered again (`router.refresh()`), so every re-authentication form knows
 * whether to offer "Use my app".
 */
export function AuthenticatorSettings({
  initialEnabled,
  codesLeft,
}: {
  initialEnabled: boolean;
  codesLeft: BackupCodesLeft;
}) {
  const t = useTranslations('authenticator');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [step, setStep] = useState<Step>({ kind: 'idle' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** The QR image of the set-up it was drawn for (a new attempt never shows an old picture). */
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
    setDone(null);
    try {
      await fn();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  /** The server's answer wins: a 409 means the switch was used elsewhere (EC-144) or the set-up was cancelled. */
  function resync(nowEnabled: boolean) {
    setEnabled(nowEnabled);
    setStep({ kind: 'idle' });
    router.refresh();
  }

  async function turnOff() {
    await run(async () => {
      const res = await api<{ authenticatorAppEnabled: boolean }>(locale, '/auth/mfa/disable', {
        method: 'POST',
      });
      if (!res.ok) {
        if (res.status === 409) resync(false);
        return setError(res.problem.title);
      }
      resync(res.data.authenticatorAppEnabled);
      setDone(t('doneOff'));
    });
  }

  async function turnOn() {
    await run(async () => {
      const res = await api<{ challengeToken: string; factorId: string; otpauthUri: string }>(
        locale,
        '/auth/mfa/enable',
        { method: 'POST' },
      );
      if (!res.ok) {
        if (res.status === 409) resync(true);
        return setError(res.problem.title);
      }
      setAttempt(0);
      // The manual-entry key, for people who cannot scan the QR code.
      const secret = new URL(res.data.otpauthUri).searchParams.get('secret') ?? '';
      setStep({ kind: 'on-enroll', ...res.data, secret });
    });
  }

  async function onConfirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'on-enroll') return;
    const code = toSubmittedCode(String(new FormData(e.currentTarget).get('otp') ?? ''));
    await run(async () => {
      const res = await api<{ backupCodes: BackupCodeSet }>(locale, '/auth/mfa/enable/confirm', {
        method: 'POST',
        body: { challengeToken: step.challengeToken, factorId: step.factorId, code },
      });
      if (!res.ok) {
        if (res.status === 409) {
          // Five wrong codes (or the set-up expired): the set-up is over and the app stays off.
          resync(false);
          return setError(t('cancelled'));
        }
        setError(res.problem.title);
        return setAttempt((n) => n + 1); // the code field is cleared and focused again (DEF-023)
      }
      resync(true);
      setStep({ kind: 'codes', set: res.data.backupCodes });
      setDone(t('doneOn'));
    });
  }

  return (
    <section
      id="security"
      aria-labelledby={`${ids}-title`}
      className={`${CARD} mt-6 scroll-mt-6 p-4 sm:p-5`}
      data-testid="authenticator"
    >
      <SectionTitle id={`${ids}-title`}>{t('title')}</SectionTitle>
      <p className={HINT}>{t('emailAlways')}</p>
      <Toggle
        id={`${ids}-switch`}
        className="mt-4"
        label={t('switchLabel')}
        hint={enabled ? t('stateOn') : t('stateOff')}
        checked={enabled}
        disabled={busy || step.kind !== 'idle'}
        // The setting changes when the server says so (turning on needs the first app code).
        onChange={() => void (enabled ? turnOff() : turnOn())}
        data-testid="authenticator-switch"
      />
      <p className={HINT}>{enabled ? t('honestNote') : t('suggestion')}</p>
      {done ? <FormMessage kind="success">{done}</FormMessage> : null}
      {error && step.kind === 'idle' ? <FormMessage kind="error">{error}</FormMessage> : null}

      {step.kind === 'codes' ? (
        <BackupCodesOnce
          set={step.set}
          onSaved={() => {
            setStep({ kind: 'idle' });
            setDone(null);
            router.refresh(); // how many are left comes from the server
          }}
        />
      ) : null}
      {step.kind === 'idle' && enabled ? (
        <BackupCodeSettings
          left={codesLeft}
          onNewSet={(set) => {
            setDone(null);
            setStep({ kind: 'codes', set });
          }}
        />
      ) : null}

      {step.kind === 'on-enroll' ? (
        <form
          key="on-enroll"
          onSubmit={(e) => void onConfirm(e)}
          className="mt-4 rounded-control border-2 border-accent bg-surface p-4"
          aria-labelledby={`${ids}-enroll-title`}
          data-testid="authenticator-enroll"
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
            <bdi dir="ltr" className="font-mono break-all" data-testid="totp-secret">
              {step.secret}
            </bdi>
          </p>
          <label className={`mt-3 ${LABEL}`} htmlFor={`${ids}-enroll-code`}>
            {t('code')}
          </label>
          <OneTimeCodeInput
            key={attempt}
            id={`${ids}-enroll-code`}
            busy={busy}
            focusOnMount
            className={field}
          />
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="submit" className={buttonClasses('primary')} disabled={busy}>
              {busy ? t('working') : t('confirmOn')}
            </button>
            <button
              type="button"
              className={buttonClasses('secondary')}
              onClick={() => {
                // Leaving keeps the app off (EC-106); the unconfirmed factor is replaced at the next switch-on.
                setError(null);
                setStep({ kind: 'idle' });
              }}
              disabled={busy}
            >
              {t('cancel')}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
