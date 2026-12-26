'use client';

import { useLocale, useTranslations } from 'next-intl';
import QRCode from 'qrcode';
import { useEffect, useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { FormMessage } from '../form-message';
import { toSubmittedCode } from '../one-time-code';
import { OneTimeCodeInput } from '../one-time-code-input';
import { Button } from '../ui/button';
import { HINT, INPUT, LABEL } from '../ui/field';
import { BackupCodesOnce, type BackupCodeSet } from '../backup-codes';
import { useSingleRun } from './use-single-run';

/**
 * CR-020 C3 (US-130, US-134; API-216, API-217; RULE-134, RULE-136): a new QR code, the first code from the app, then the
 * backup codes. Used for the first set-up, and with a re-authentication token to replace the app.
 */
export function StaffAppSetup({ reauthToken, onDone }: { reauthToken?: string; onDone: () => void }) {
  const t = useTranslations('admin.app');
  const locale = useLocale() as Locale;
  const id = useId();
  const [factor, setFactor] = useState<{ factorId: string; otpauthUri: string } | null>(null);
  const [qr, setQr] = useState<{ uri: string; data: string } | null>(null);
  const [codes, setCodes] = useState<BackupCodeSet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, run] = useSingleRun();
  const headers: Record<string, string> = reauthToken ? { 'X-Reauth-Token': reauthToken } : {};

  useEffect(() => {
    if (!factor) return;
    const uri = factor.otpauthUri;
    QRCode.toDataURL(uri, { margin: 1, width: 200 }).then(
      (data) => setQr({ uri, data }),
      () => setQr(null),
    );
  }, [factor]);

  function start() {
    void run(async () => {
      setError(null);
      const res = await api<{ factorId: string; otpauthUri: string }>(locale, '/admin/auth/app/enrol', {
        method: 'POST',
        headers,
      });
      if (!res.ok) return setError(res.problem.title);
      setAttempt(0);
      setFactor(res.data);
    });
  }

  function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = toSubmittedCode(String(new FormData(e.currentTarget).get('otp') ?? ''));
    void run(async () => {
      setError(null);
      const res = await api<{ backupCodes: BackupCodeSet }>(locale, '/admin/auth/app/enrol/confirm', {
        method: 'POST',
        headers,
        body: { factorId: factor?.factorId, code },
      });
      if (res.ok) return setCodes(res.data.backupCodes);
      if (res.status === 409) {
        setFactor(null); // five wrong codes or too late: a new QR code is needed
        return setError(t('startAgain'));
      }
      setError(res.problem.title);
      setAttempt((n) => n + 1);
    });
  }

  if (codes) return <BackupCodesOnce portal set={codes} onSaved={onDone} />;
  const message = error ? <FormMessage kind="error">{error}</FormMessage> : null;
  if (!factor)
    return (
      <div className="mt-6">
        <p className="text-sm">{t('intro')}</p>
        {message}
        <Button className="mt-5 w-full" onClick={start} loading={busy} data-testid="staff-app-start">
          {t('start')}
        </Button>
      </div>
    );
  return (
    <form className="mt-6" onSubmit={onCode} data-testid="staff-app-enrol">
      <p className="text-sm">{t('scan')}</p>
      {qr?.uri === factor.otpauthUri ? (
        // eslint-disable-next-line @next/next/no-img-element -- data: URL generated in the browser
        <img
          src={qr.data}
          alt={t('qrAlt')}
          width={200}
          height={200}
          className="mx-auto mt-4 rounded-card border border-line"
        />
      ) : null}
      <p className={`mt-3 ${HINT}`}>
        {t('manualKey')}{' '}
        <bdi dir="ltr" className="font-mono break-all text-ink" data-testid="staff-totp-secret">
          {new URL(factor.otpauthUri).searchParams.get('secret')}
        </bdi>
      </p>
      <label className={`mt-4 ${LABEL}`} htmlFor={id}>
        {t('code')}
      </label>
      <OneTimeCodeInput
        key={attempt}
        id={id}
        busy={busy}
        focusOnMount
        className={`mt-1 ${INPUT} text-base`}
      />
      {message}
      <Button type="submit" className="mt-5 w-full" loading={busy}>
        {t('confirm')}
      </Button>
    </form>
  );
}
