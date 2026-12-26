'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import { Button } from './ui/button';
import { HINT } from './ui/field';

export interface BackupCodeSet {
  codes: string[];
  createdAt: string;
}

/** RULE-136: the 10 codes, shown once. The person says that they are saved before the page goes on. */
export function BackupCodesOnce({
  set,
  onSaved,
  portal = false,
}: {
  set: BackupCodeSet;
  onSaved: () => void;
  /** The codes of a portal sign-in: the saved file says so, a customer login has its own (RULE-137). */
  portal?: boolean;
}) {
  const t = useTranslations('backupCodes');
  const [copied, setCopied] = useState(false);
  const text = set.codes.join('\n');
  const file = `data:text/plain;charset=utf-8,${encodeURIComponent(`${t(portal ? 'fileTitlePortal' : 'fileTitle')}\n\n${text}\n`)}`;
  return (
    <section className="mt-6" aria-labelledby="backup-codes-title" data-testid="backup-codes">
      <h2 id="backup-codes-title" className="font-semibold">
        {t('title')}
      </h2>
      <p className={HINT}>{t('once')}</p>
      <ul
        dir="ltr"
        className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-control border border-line bg-surface-2 p-3 text-center font-mono text-sm"
      >
        {set.codes.map((code) => (
          <li key={code} data-testid="backup-code">
            {code}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            void navigator.clipboard.writeText(text).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? t('copied') : t('copy')}
        </Button>
        <a
          href={file}
          download={`moaaztech-squad${portal ? '-admin' : ''}-backup-codes.txt`}
          className="press inline-flex min-h-9 items-center rounded-control border border-line bg-surface px-3 py-1.5 text-sm font-semibold hover:border-accent"
        >
          {t('download')}
        </a>
      </div>
      <Button className="mt-5 w-full" onClick={onSaved} data-testid="backup-codes-saved">
        {t('saved')}
      </Button>
    </section>
  );
}
