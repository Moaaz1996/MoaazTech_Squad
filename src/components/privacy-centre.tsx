'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState, type FormEvent } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { reauthBody } from './one-time-code';
import { OneTimeCodeInput } from './one-time-code-input';
import { useSecondFactorEnabled } from './second-factor-state';
import { grantUsable, ReauthForm, type ReauthGrant } from './reauth-form';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { chipClasses } from './ui/chip';
import { buttonClasses } from './ui/button';
import { PageHeader, SECTION_TITLE } from './ui/card';

/** RULE-086: the same 3 minutes as the server (`EXPORT_CANCEL_AFTER_MS` in data-rights.ts). */
const EXPORT_CANCEL_AFTER_MS = 3 * 60_000;

const field = 'mt-1 block w-full max-w-xs rounded-control border border-line px-3 py-2';
const primaryButton =
  'rounded-control press bg-brand-gradient-strong px-4 py-2 font-semibold text-on-brand shadow-card hover:shadow-pop disabled:opacity-60';
const dangerButton = `${buttonClasses('danger-solid')} disabled:opacity-60`;
const secondaryButton =
  'rounded-control press border border-line bg-surface px-4 py-2 font-semibold text-ink hover:border-accent';

export interface ExportView {
  id: string;
  status: 'queued' | 'building' | 'ready' | 'expired' | 'failed' | 'cancelled';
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
  const secondFactor = useSecondFactorEnabled(); // CR-016: no code field while the second factor is off
  const tsf = useTranslations('secondFactor');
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
  // RULE-086: Cancel is offered once the export has been pending for 3 minutes; before that a hint says so.
  const [now, setNow] = useState(() => Date.now());
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pending]);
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

  /** API-116 (RULE-086, no re-authentication). A refusal (409: no longer pending) refreshes the row. */
  async function cancelExport(id: string) {
    setExportMessage(null);
    setBusy(true);
    const res = await api<ExportView>(locale, `/privacy/exports/${id}/cancel`, { method: 'POST' });
    setBusy(false);
    setConfirmCancel(null);
    if (!res.ok) {
      const fresh = await api<ExportView>(locale, `/privacy/exports/${id}`);
      if (fresh.ok) setExports((list) => list.map((e) => (e.id === id ? fresh.data : e)));
      return setExportMessage({ kind: 'error', text: res.problem.title });
    }
    setExports((list) => list.map((e) => (e.id === id ? res.data : e)));
    setExportMessage({ kind: 'success', text: t('exportCancelled') });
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
      body: reauthBody(form, secondFactor),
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
      <PageHeader title={t('title')} subtitle={t('intro')} />

      <section
        aria-labelledby={`${ids}-export`}
        className="mt-8 rounded-card border border-line bg-surface shadow-card p-4"
      >
        <h2 id={`${ids}-export`} className={SECTION_TITLE}>
          {t('exportTitle')}
        </h2>
        <p className="mt-1 max-w-prose text-sm text-mute">{t('exportIntro')}</p>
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
                className="flex flex-wrap items-center gap-3 rounded-control border border-line p-3 text-sm"
              >
                <span>
                  {t('exportRequestedAt')} <bdi>{format.format(new Date(e.requestedAt))}</bdi>
                </span>
                <span className={chipClasses('neutral')} data-testid="export-status">
                  {t(`exportStatus_${e.status}`)}
                </span>
                {e.status === 'queued' || e.status === 'building' ? (
                  now - new Date(e.requestedAt).getTime() >= EXPORT_CANCEL_AFTER_MS ? (
                    confirmCancel === e.id ? (
                      <span
                        className="flex flex-wrap items-center gap-2"
                        role="group"
                        data-testid="export-cancel-confirm"
                      >
                        <span>{t('exportCancelQuestion')}</span>
                        <button
                          type="button"
                          className={dangerButton}
                          onClick={() => void cancelExport(e.id)}
                          disabled={busy}
                          data-testid="export-cancel-yes"
                        >
                          {t('exportCancelConfirm')}
                        </button>
                        <button
                          type="button"
                          className={secondaryButton}
                          onClick={() => setConfirmCancel(null)}
                          data-testid="export-cancel-keep"
                        >
                          {t('exportCancelKeep')}
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={secondaryButton}
                        onClick={() => setConfirmCancel(e.id)}
                        data-testid="export-cancel"
                      >
                        {t('exportCancel')}
                      </button>
                    )
                  ) : (
                    <span className="text-mute" data-testid="export-cancel-hint">
                      {t('exportCancelHint')}
                    </span>
                  )
                ) : null}
                {e.status === 'ready' && e.expiresAt ? (
                  <>
                    <span>
                      {t('exportExpires')} <bdi>{format.format(new Date(e.expiresAt))}</bdi>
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
        className="mt-8 rounded-card border-2 border-err/40 bg-surface p-4"
      >
        <h2 id={`${ids}-delete`} className="text-lg font-semibold text-err">
          {t('deleteTitle')}
        </h2>
        <p className="mt-1 max-w-prose text-sm text-mute">{t('deleteIntro')}</p>
        {receipt ? (
          <p
            className="mt-3 rounded-control bg-ok-bg p-3 text-sm text-ok"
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
            <p className="mt-1 text-sm text-mute">
              {secondFactor ? t('reauthHelp') : tsf('reauthPasswordOnly')}
            </p>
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
            {secondFactor ? (
              <label className="mt-3 block text-sm font-medium">
                {t('code')}
                <OneTimeCodeInput
                  key={reauthAttempt}
                  busy={busy}
                  focusOnMount={reauthAttempt > 0}
                  className={field}
                />
              </label>
            ) : null}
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
            <p className="mt-1 text-sm text-mute">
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
