'use client';

import { useTranslations } from 'next-intl';

import type { DocumentView } from './file-upload';

/** Status line of one file (RULE-011, RULE-073): the owner is told before a file without text is used. */
export function FileStatus({
  status,
  rejectionReason,
  noTextReason,
}: {
  status: DocumentView['status'] | 'uploading';
  rejectionReason?: string | null;
  noTextReason?: string | null;
}) {
  const t = useTranslations('files');
  const tone =
    status === 'ready'
      ? 'bg-green-100 text-green-900'
      : status === 'rejected' || status === 'failed'
        ? 'bg-red-100 text-red-900'
        : status === 'no_text'
          ? 'bg-amber-100 text-amber-950'
          : 'bg-slate-100 text-slate-800';
  const reason =
    status === 'no_text' && noTextReason && t.has(`noText_${noTextReason}`)
      ? t(`noText_${noTextReason}`)
      : status === 'rejected' && rejectionReason && t.has(`reject_${rejectionReason}`)
        ? t(`reject_${rejectionReason}`)
        : null;
  return (
    <span
      className="inline-flex flex-wrap items-center gap-1 text-xs"
      data-testid="file-status"
      data-status={status}
    >
      <span className={`rounded-full px-2 py-0.5 font-medium ${tone}`}>{t(`status_${status}`)}</span>
      {reason ? <span role={status === 'rejected' ? 'alert' : undefined}>{reason}</span> : null}
    </span>
  );
}
