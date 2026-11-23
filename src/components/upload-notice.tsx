'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';

export interface UploadNoticeInfo {
  provider: string;
  displayName: string;
  policyUrl: string | null;
  noticeVersion: number;
}

/**
 * US-005, FR-016, RULE-012: the data-transfer notice before the first upload. `ensure()` resolves true once the
 * owner has acknowledged it (stored with API-023), false if they cancel.
 */
export function useUploadNotice(initial: UploadNoticeInfo | null): {
  ensure: () => Promise<boolean>;
  dialog: ReactNode;
} {
  const t = useTranslations('uploadNotice');
  const locale = useLocale() as Locale;
  const [notice, setNotice] = useState(initial);
  const [open, setOpen] = useState<((ok: boolean) => void) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);

  async function accept() {
    if (!notice || !open) return;
    const res = await api(locale, '/privacy/data-transfer-acknowledgements', {
      method: 'POST',
      body: { provider: notice.provider, noticeVersion: notice.noticeVersion },
    });
    if (!res.ok) {
      setError(res.problem.title);
      return;
    }
    setNotice(null);
    open(true);
    setOpen(null);
  }

  return {
    ensure: () =>
      notice ? new Promise<boolean>((resolve) => setOpen(() => resolve)) : Promise.resolve(true),
    dialog: (
      <dialog
        ref={ref}
        aria-labelledby="upload-notice-title"
        onCancel={() => {
          open?.(false);
          setOpen(null);
        }}
        className="max-w-md rounded-lg p-0 backdrop:bg-slate-900/40"
        data-testid="upload-notice"
      >
        {notice && open ? (
          <div className="p-5">
            <h2 id="upload-notice-title" className="text-lg font-semibold">
              {t('title')}
            </h2>
            <p className="mt-2 text-sm text-slate-800">{t('body', { provider: notice.displayName })}</p>
            {notice.policyUrl ? (
              <a
                href={notice.policyUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-2 inline-block text-sm text-brand-700 underline"
              >
                {t('policy')}
              </a>
            ) : null}
            {error ? <p className="mt-2 text-sm text-red-800">{error}</p> : null}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  open(false);
                  setOpen(null);
                }}
                className="rounded-md border border-slate-300 px-4 py-2"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={() => void accept()}
                className="rounded-md bg-brand-700 px-4 py-2 font-semibold text-white"
              >
                {t('accept')}
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    ),
  };
}
