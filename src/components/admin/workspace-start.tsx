'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, PageHeader } from '../ui/card';
import { LINK } from '../ui/field';
import type { UploadNoticeInfo } from '../upload-notice';
import { useSingleRun } from './use-single-run';

/** API-249 (US-158, EC-321): the first opening makes the empty workspace; asking twice gives the same one. */
export function WorkspaceStart() {
  const t = useTranslations('admin.workspace');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useSingleRun();
  const asked = useRef(false);

  const open = () =>
    run(async () => {
      setError(null);
      const res = await api(locale, '/admin/workspace', { method: 'POST' });
      if (res.ok) router.refresh();
      else setError(res.problem.title);
    });

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void open();
  });

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      {error ? (
        <>
          <FormMessage kind="error">{error}</FormMessage>
          <Button className="mt-4" loading={busy} onClick={() => void open()}>
            {t('tryAgain')}
          </Button>
        </>
      ) : (
        <p role="status" className="text-sm text-mute">
          {t('preparing')}
        </p>
      )}
    </>
  );
}

/** RULE-012: before the first text goes to an AI provider of the platform, the notice about it (API-023). */
export function WorkspaceNotice({ notice }: { notice: UploadNoticeInfo }) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useSingleRun();

  const accept = () =>
    run(async () => {
      const { provider, noticeVersion } = notice;
      const res = await api(locale, '/privacy/data-transfer-acknowledgements', {
        method: 'POST',
        body: { provider, noticeVersion },
      });
      if (res.ok) router.refresh();
      else setError(res.problem.title);
    });

  return (
    <>
      <PageHeader title={t('admin.workspace.title')} subtitle={t('admin.workspace.subtitle')} />
      <section className={CARD} aria-labelledby="workspace-notice" data-testid="workspace-notice">
        <h2 id="workspace-notice" className="font-semibold">
          {t('admin.workspace.noticeTitle')}
        </h2>
        <p className="mt-2 text-sm">{t('admin.workspace.notice', { provider: notice.displayName })}</p>
        {notice.policyUrl ? (
          <a
            href={notice.policyUrl}
            target="_blank"
            rel="noreferrer noopener"
            className={`mt-2 inline-block text-sm ${LINK}`}
          >
            {t('uploadNotice.policy')}
          </a>
        ) : null}
        <div className="mt-4">
          <Button loading={busy} onClick={() => void accept()}>
            {t('uploadNotice.accept')}
          </Button>
        </div>
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      </section>
    </>
  );
}
