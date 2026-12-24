'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';

import { type DeleteCategory } from '@/lib/delete-categories';
import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { useAccountRole } from './account-role';
import { api } from './api-client';
import { DeleteCategoriesPicker, DeleteSummary } from './delete-categories-picker';
import { FormMessage } from './form-message';
import { reauthBody } from './one-time-code';
import { ReauthCodeField } from './reauth-code-field';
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
  categories: DeleteCategory[];
}

type DeleteStep = 'closed' | 'choose' | 'phrase' | 'reauth' | 'done';

/**
 * A re-authentication token is reused only for the same deletion after a wrong phrase, and only while it is clearly
 * inside its 5 minutes (API-007). SEC-047: it is dropped when the dialog opens or closes, when the categories are
 * chosen again and after a deletion, so every deletion asks for the password and a code.
 */
const REAUTH_REUSE_MS = 4 * 60_000;

interface HeldToken {
  token: string;
  until: number;
}

/** Kept outside the component: the clock is read in event handlers only. */
function holdToken(token: string): HeldToken {
  return { token, until: Date.now() + REAUTH_REUSE_MS };
}

function stillHeld(held: HeldToken | null): held is HeldToken {
  return held !== null && held.until > Date.now();
}

/**
 * US-055 export (API-102, API-103; RULE-063) and US-056 delete everything (API-007, API-104; RULE-062, RULE-093):
 * requesting an export needs the password and a code (CR-007 D-2); the export is prepared in the background and kept
 * 7 days, and each Download asks for a new 15-minute link (CR-007 D-3). Delete everything, in the order of CR-017
 * §3.7: tick the categories (nothing ticked at first, "Select all"; Continue disabled until one is ticked) → the
 * summary of what is removed and what stays → the exact phrase → the password and a code → delete. Nobody is signed
 * out; the receipt names the removed categories and when backups are purged.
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
  const canDelete = useAccountRole() === 'owner'; // CR-020 C2b (RULE-107): the owner alone
  const trc = useTranslations('reauthCode');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [exports, setExports] = useState(initialExports);
  const [exportMessage, setExportMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(
    null,
  );
  const [step, setStep] = useState<DeleteStep>('closed');
  const [categories, setCategories] = useState<DeleteCategory[]>([]);
  const [typedPhrase, setTypedPhrase] = useState('');
  // Like ai-connections-manager: a reauth token is reused for a few minutes (ADR-007 window).
  const reauthToken = useRef<HeldToken | null>(null);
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
  const list = new Intl.ListFormat(intlLocaleOf(locale), { style: 'long', type: 'conjunction' });
  const readyExport = exports.some((e) => e.status === 'ready');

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

  function startDelete() {
    reauthToken.current = null; // SEC-047
    setDeleteError(null);
    setCategories([]); // nothing ticked when the dialog opens (RULE-093, owner decision 2026-12-15)
    setTypedPhrase('');
    setStep('choose');
  }

  function closeDelete() {
    reauthToken.current = null; // SEC-047
    setDeleteError(null);
    setStep('closed');
  }

  function onChoose(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (categories.length === 0) return; // EC-146: the button is disabled too
    reauthToken.current = null; // SEC-047: a new choice needs a new re-authentication
    setDeleteError(null);
    setStep('phrase');
  }

  /** The phrase is checked by the server (422 DELETE_CONFIRMATION_MISMATCH); then the password and a code. */
  function onPhrase(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setDeleteError(null);
    const typed = String(new FormData(e.currentTarget).get('phrase') ?? '');
    setTypedPhrase(typed);
    const held = reauthToken.current;
    if (stillHeld(held)) {
      void submitDelete(held.token, typed);
      return;
    }
    setStep('reauth');
  }

  async function onReauth(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return; // ENH-002: no second submit while the first is running
    setDeleteError(null);
    const body = reauthBody(new FormData(e.currentTarget));
    if (!body) return setDeleteError(trc('chooseFirst'));
    setBusy(true);
    const res = await api<{ reauthToken: string }>(locale, '/auth/reauthenticate', {
      method: 'POST',
      body,
    });
    setBusy(false);
    if (!res.ok) {
      setReauthAttempt((n) => n + 1); // DEF-023: the code field is cleared and focused again
      return setDeleteError(res.problem.title);
    }
    reauthToken.current = holdToken(res.data.reauthToken);
    await submitDelete(res.data.reauthToken, typedPhrase);
  }

  async function submitDelete(token: string, typed: string) {
    setBusy(true);
    const res = await api<ReceiptView>(locale, '/privacy/delete-everything', {
      method: 'POST',
      body: { confirmationPhrase: typed, categories },
      headers: { 'X-Reauth-Token': token },
    });
    setBusy(false);
    if (!res.ok) {
      if (res.problem.code === 'REAUTH_REQUIRED') {
        reauthToken.current = null;
        setStep('reauth');
      } else {
        setStep(res.problem.code === 'DELETE_CONFIRMATION_MISMATCH' ? 'phrase' : 'choose');
      }
      return setDeleteError(res.problem.title);
    }
    reauthToken.current = null; // SEC-047: the next deletion asks again
    setReceipt(res.data);
    // EC-150: a pending export was cancelled; with Data exports ticked every export is gone.
    setExports((current) =>
      res.data.categories.includes('exports')
        ? []
        : current.map((x) =>
            x.status === 'queued' || x.status === 'building' ? { ...x, status: 'cancelled' } : x,
          ),
    );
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

      {canDelete ? (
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
                categories: list.format(receipt.categories.map((c) => t(`category_${c}`))),
                purgeBy: format.format(new Date(receipt.backupsPurgeBy)),
              })}{' '}
              {step === 'done' ? t('deleteDoneNote') : null}
            </p>
          ) : null}
          {step === 'closed' || step === 'done' ? (
            <button
              type="button"
              className={`mt-4 ${dangerButton}`}
              onClick={startDelete}
              data-testid="delete-start"
            >
              {t('deleteButton')}
            </button>
          ) : null}
          {step === 'choose' ? (
            <form
              {...nonCredentialFormProps}
              onSubmit={onChoose}
              className="mt-4"
              aria-labelledby={`${ids}-choose`}
            >
              <h3 id={`${ids}-choose`} className="font-semibold">
                {t('chooseTitle')}
              </h3>
              <p className="mt-1 text-sm text-mute">{t('chooseHelp')}</p>
              <DeleteCategoriesPicker selected={categories} onChange={setCategories} disabled={busy} />
              <DeleteSummary
                selected={categories}
                readyExport={readyExport}
                pendingExport={Boolean(pending)}
              />
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="submit"
                  className={dangerButton}
                  disabled={busy || categories.length === 0}
                  aria-describedby={categories.length === 0 ? `${ids}-none` : undefined}
                  data-testid="delete-continue"
                >
                  {t('continue')}
                </button>
                <button type="button" className={secondaryButton} onClick={closeDelete}>
                  {t('cancel')}
                </button>
              </div>
              {categories.length === 0 ? (
                <p id={`${ids}-none`} className="mt-2 text-sm text-mute">
                  {t('nothingChosen')}
                </p>
              ) : null}
            </form>
          ) : null}
          {step === 'phrase' ? (
            <form
              {...nonCredentialFormProps}
              onSubmit={onPhrase}
              className="mt-4"
              aria-labelledby={`${ids}-phrase`}
            >
              <h3 id={`${ids}-phrase`} className="font-semibold">
                {t('phraseTitle')}
              </h3>
              <DeleteSummary
                selected={categories}
                readyExport={readyExport}
                pendingExport={Boolean(pending)}
              />
              <p className="mt-3 text-sm text-mute">
                {t('phraseHelp')} <bdi className="font-mono font-semibold">{phrase}</bdi>
              </p>
              <label className="mt-3 block text-sm font-medium">
                {t('phraseLabel')}
                <input
                  {...nonCredentialInputProps}
                  name="phrase"
                  required
                  defaultValue={typedPhrase}
                  className={field}
                  data-testid="delete-phrase"
                />
              </label>
              <div className="mt-4 flex flex-wrap gap-3">
                <button type="submit" className={dangerButton} disabled={busy} data-testid="delete-confirm">
                  {t('deleteConfirm')}
                </button>
                <button type="button" className={secondaryButton} onClick={() => setStep('choose')}>
                  {t('back')}
                </button>
                <button type="button" className={secondaryButton} onClick={closeDelete}>
                  {t('cancel')}
                </button>
              </div>
            </form>
          ) : null}
          {step === 'reauth' ? (
            <form onSubmit={onReauth} className="mt-4" aria-labelledby={`${ids}-reauth`}>
              <h3 id={`${ids}-reauth`} className="font-semibold">
                {t('reauthTitle')}
              </h3>
              <p className="mt-1 text-sm text-mute">{t('reauthHelp')}</p>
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
              <ReauthCodeField attempt={reauthAttempt} busy={busy} className={field} />
              <div className="mt-4 flex flex-wrap gap-3">
                <button type="submit" className={dangerButton} disabled={busy} data-testid="delete-reauth">
                  {t('reauthDelete')}
                </button>
                <button type="button" className={secondaryButton} onClick={closeDelete}>
                  {t('cancel')}
                </button>
              </div>
            </form>
          ) : null}
          {deleteError ? <FormMessage kind="error">{deleteError}</FormMessage> : null}
        </section>
      ) : null}
    </>
  );
}
