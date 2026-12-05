'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';
import { LINK } from './ui/field';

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
      <Dialog
        open={Boolean(notice && open)}
        onClose={() => {
          open?.(false);
          setOpen(null);
        }}
        title={t('title')}
        testId="upload-notice"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                open?.(false);
                setOpen(null);
              }}
            >
              {t('cancel')}
            </Button>
            <Button onClick={() => void accept()}>{t('accept')}</Button>
          </>
        }
      >
        {notice ? (
          <div className="text-sm">
            <p>{t('body', { provider: notice.displayName })}</p>
            {notice.policyUrl ? (
              <a
                href={notice.policyUrl}
                target="_blank"
                rel="noreferrer noopener"
                className={`mt-2 inline-block ${LINK}`}
              >
                {t('policy')}
              </a>
            ) : null}
            {error ? (
              <p role="alert" className="mt-2 text-err">
                {error}
              </p>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    ),
  };
}
