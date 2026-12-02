'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState, type FormEvent } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { toSubmittedCode } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';
import { grantUsable, ReauthForm, type ReauthGrant } from './reauth-form';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';

const field = 'mt-1 block w-full max-w-xs rounded-md border border-slate-300 px-3 py-2';
const primaryButton =
  'rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-60';
const dangerButton =
  'rounded-md bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800 disabled:opacity-60';
const secondaryButton = 'rounded-md border border-slate-300 bg-white px-4 py-2 font-medium hover:bg-slate-50';

export interface ExportView {
  id: string;
  status: 'queued' | 'building' | 'ready' | 'expired' | 'failed';
  requestedAt: string;
  readyAt: string | null;
  downloadUrl: string | null;
  expiresAt: string | null;
}

export interface ReceiptView {
  deletionId: string;
  requestedAt: string;
  backupsPurgeBy: string;
}

type DeleteStep = 'closed' | 'reauth' | 'phrase' | 'done';

/**
 * US-055 export (API-102, API-103; RULE-063) and US-056 delete everything (API-007, API-104; RULE-062):
 * requesting an export needs the password and authenticator code (CR-007 D-2); the export is prepared in the
 * background and kept 7 days, and each Download asks for a new 15-minute link (CR-007 D-3); deleting everything needs the
 * password and authenticator code, then the exact phrase, and shows when backups will be purged.
 */
export function PrivacyCentre({
  exports: initialExports,
  timeZone,
  lastReceipt,
}: {
  exports: ExportView[];
  timeZone: string;
  lastReceipt: ReceiptView | null;
}) {
  const t = useTranslations('privacyCentre');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [exports, setExports] = useState(initialExports);
  const [exportMessage, setExportMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(
    null,
  );
  const [step, setStep] = useState<DeleteStep>('closed');
  const [reauthToken, setReauthToken] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptView | null>(lastReceipt);
  const [busy, setBusy] = useState(false);
  const [reauthAttempt, setReauthAttempt] = useState(0);
  const [exportReauth, setExportReauth] = useState(false);
  const [exportGrant, setExportGrant] = useState<ReauthGrant | null>(null);
  const format = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23',
    timeZone,
  });
  const phrase = locale === 'ar' ? 'احذف كل شيء' : 'DELETE EVERYTHING';

  const pending = exports.find((e) => e.status === 'queued' || e.status === 'building');
  // The export is built in the background: poll its status while it is being prepared.
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(async () => {
      const res = await api<ExportView>(locale, `/privacy/exports/${pending.id}`);
      if (res.ok) setExports((list) => list.map((e) => (e.id === res.data.id ? res.data : e)));
    }, 2000);
    return () => clearInterval(timer);
  }, [pending, locale]);

  /** API-102 with a re-authentication (CR-007 D-2): asks for password and code unless a recent one is usable. */
  async function requestExport(grant: ReauthGrant | null = exportGrant) {
    setExportMessage(null);
    if (!grantUsable(grant)) {
      setExportGrant(null);
      return setExportReauth(true);
    }
    setBusy(true);
    const res = await api<ExportView>(locale, '/privacy/exports', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID(), 'X-Reauth-Token': grant.token },
    });
    setBusy(false);
    if (!res.ok) {
      if (res.problem.code === 'REAUTH_REQUIRED') {
        setExportGrant(null);
        setExportReauth(true);
      }
      return setExportMessage({ kind: 'error', text: res.problem.title });
    }
    setExportReauth(false);
    setExports((list) => [res.data, ...list]);
    setExportMessage({ kind: 'success', text: t('exportRequested') });
  }

  async function download(id: string) {
    const res = await api<ExportView>(locale, `/privacy/exports/${id}`);
    if (!res.ok) {
      if (res.status === 410) {
        setExports((list) =>
          list.map((e) => (e.id === id ? { ...e, status: 'expired', downloadUrl: null } : e)),
        );
      }
      return setExportMessage({ kind: 'error', text: res.problem.title });
    }
    setExports((list) => list.map((e) => (e.id === id ? res.data : e)));
    if (res.data.downloadUrl) window.location.assign(res.data.downloadUrl);
  }

  async function onReauth(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return; // ENH-002: no second submit while the first is running
    setDeleteError(null);
    const form = new FormData(e.currentTarget);
    setBusy(true);
    const res = await api<{ reauthToken: string }>(locale, '/auth/reauthenticate', {
      method: 'POST',
      body: { password: form.get('password'), code: toSubmittedCode(String(form.get('otp') ?? '')) },
    });
    setBusy(false);
    if (!res.ok) {
      setReauthAttempt((n) => n + 1); // DEF-023: the code field is cleared and focused again
      return setDeleteError(res.problem.title);
    }
    setReauthToken(res.data.reauthToken);
    setStep('phrase');
  }

  async function onDelete(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setDeleteError(null);
    const typed = String(new FormData(e.currentTarget).get('phrase') ?? '');
    setBusy(true);
    const res = await api<ReceiptView>(locale, '/privacy/delete-everything', {
      method: 'POST',
      body: { confirmationPhrase: typed },
      headers: { 'X-Reauth-Token': reauthToken ?? '' },
    });
    setBusy(false);
    if (!res.ok) {
      if (res.problem.code === 'REAUTH_REQUIRED') setStep('reauth');
      return setDeleteError(res.problem.title);
    }
    setReceipt(res.data);
    setExports([]);
    setStep('done');
  }

  return (
    <>
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      <p className="mt-2 max-w-prose text-slate-700">{t('intro')}</p>

      <section
        aria-labelledby={`${ids}-export`}
        className="mt-8 rounded-lg border border-slate-200 bg-white p-4"
      >
        <h2 id={`${ids}-export`} className="text-lg font-semibold">
          {t('exportTitle')}
        </h2>
        <p className="mt-1 max-w-prose text-sm text-slate-700">{t('exportIntro')}</p>
        <button
          type="button"
          className={`mt-4 ${primaryButton}`}
          onClick={() => void requestExport()}
          disabled={busy || exportReauth || Boolean(pending)}
          data-testid="export-request"
        >
          {t('exportButton')}
        </button>
        {exportReauth ? (
          <ReauthForm
            testId="export-reauth"
            labels={{
              title: t('reauthTitle'),
              help: t('exportReauthHelp'),
              password: t('password'),
              code: t('code'),
              submit: t('continue'),
              cancel: t('cancel'),
            }}
            onGranted={async (granted) => {
              setExportGrant(granted);
              await requestExport(granted);
            }}
            onCancel={() => setExportReauth(false)}
          />
        ) : null}
        {exportMessage ? <FormMessage kind={exportMessage.kind}>{exportMessage.text}</FormMessage> : null}
        {exports.length > 0 ? (
          <ul className="mt-4 space-y-2" data-testid="export-list">
            {exports.map((e) => (
              <li
                key={e.id}
                className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 p-3 text-sm"
              >
                <span>
                  {t('exportRequestedAt')} <bdi dir="ltr">{format.format(new Date(e.requestedAt))}</bdi>
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs" data-testid="export-status">
                  {t(`exportStatus_${e.status}`)}
                </span>
                {e.status === 'ready' && e.expiresAt ? (
                  <>
                    <span>
                      {t('exportExpires')} <bdi dir="ltr">{format.format(new Date(e.expiresAt))}</bdi>
                    </span>
                    <button
                      type="button"
                      className={secondaryButton}
                      onClick={() => void download(e.id)}
                      data-testid="export-download"
                    >
                      {t('exportDownload')}
                    </button>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section
        aria-labelledby={`${ids}-delete`}
        className="mt-8 rounded-lg border-2 border-red-200 bg-white p-4"
      >
        <h2 id={`${ids}-delete`} className="text-lg font-semibold text-red-800">
          {t('deleteTitle')}
        </h2>
        <p className="mt-1 max-w-prose text-sm text-slate-700">{t('deleteIntro')}</p>
        {receipt ? (
          <p
            className="mt-3 rounded-md bg-green-50 p-3 text-sm text-green-800"
            role="status"
            data-testid="delete-receipt"
          >
            {t('deleteReceipt', {
              at: format.format(new Date(receipt.requestedAt)),
              purgeBy: format.format(new Date(receipt.backupsPurgeBy)),
            })}
          </p>
        ) : null}
        {step === 'closed' || step === 'done' ? (
          <button
            type="button"
            className={`mt-4 ${dangerButton}`}
            onClick={() => {
              setDeleteError(null);
              setStep('reauth');
            }}
            data-testid="delete-start"
          >
            {t('deleteButton')}
          </button>
        ) : null}
        {step === 'reauth' ? (
          <form onSubmit={onReauth} className="mt-4" aria-labelledby={`${ids}-reauth`}>
            <h3 id={`${ids}-reauth`} className="font-semibold">
              {t('reauthTitle')}
            </h3>
            <p className="mt-1 text-sm text-slate-700">{t('reauthHelp')}</p>
            <label className="mt-3 block text-sm font-medium">
              {t('password')}
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                className={field}
              />
            </label>
            <label className="mt-3 block text-sm font-medium">
              {t('code')}
              <OneTimeCodeInput
                key={reauthAttempt}
                busy={busy}
                focusOnMount={reauthAttempt > 0}
                className={field}
              />
            </label>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="submit" className={primaryButton} disabled={busy} data-testid="delete-reauth">
                {t('continue')}
              </button>
              <button type="button" className={secondaryButton} onClick={() => setStep('closed')}>
                {t('cancel')}
              </button>
            </div>
          </form>
        ) : null}
        {step === 'phrase' ? (
          <form
            {...nonCredentialFormProps}
            onSubmit={onDelete}
            className="mt-4"
            aria-labelledby={`${ids}-phrase`}
          >
            <h3 id={`${ids}-phrase`} className="font-semibold">
              {t('phraseTitle')}
            </h3>
            <p className="mt-1 text-sm text-slate-700">
              {t('phraseHelp')} <bdi className="font-mono font-semibold">{phrase}</bdi>
            </p>
            <label className="mt-3 block text-sm font-medium">
              {t('phraseLabel')}
              <input
                {...nonCredentialInputProps}
                name="phrase"
                required
                className={field}
                data-testid="delete-phrase"
              />
            </label>
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="submit" className={dangerButton} disabled={busy} data-testid="delete-confirm">
                {t('deleteConfirm')}
              </button>
              <button type="button" className={secondaryButton} onClick={() => setStep('closed')}>
                {t('cancel')}
              </button>
            </div>
          </form>
        ) : null}
        {deleteError ? <FormMessage kind="error">{deleteError}</FormMessage> : null}
      </section>
    </>
  );
}
