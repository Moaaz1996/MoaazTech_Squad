'use client';

import { useTranslations } from 'next-intl';

import { Button } from './ui/button';
import { chipClasses } from './ui/chip';
import { Dialog } from './ui/dialog';

export interface Candidate {
  kbItemId: string;
  flag: 'duplicate' | 'conflict';
  excerpt: string;
}

export type ConflictAction = 'keep_both' | 'replace' | 'discard';

/** RULE-020: nothing is stored until the person chooses what to do with a duplicate or a contradiction. */
export function ConflictDialog({
  candidates,
  onClose,
  onResolve,
}: {
  candidates: Candidate[] | null;
  onClose: () => void;
  onResolve: (resolution: { action: ConflictAction; replaceItemId?: string }) => void;
}) {
  const t = useTranslations('kb');
  return (
    <Dialog
      open={candidates !== null}
      onClose={onClose}
      title={t('conflictTitle')}
      description={t('conflictBody')}
      testId="kb-conflict"
      footer={
        <>
          <Button variant="secondary" onClick={() => onResolve({ action: 'discard' })}>
            {t('discard')}
          </Button>
          <Button
            variant="secondary"
            onClick={() => onResolve({ action: 'replace', replaceItemId: candidates?.[0]?.kbItemId })}
          >
            {t('replace')}
          </Button>
          <Button onClick={() => onResolve({ action: 'keep_both' })}>{t('keepBoth')}</Button>
        </>
      }
    >
      {candidates ? (
        <ul className="space-y-2 text-sm">
          {candidates.map((c) => (
            <li key={c.kbItemId} className="rounded-control border border-line bg-surface-2 p-3">
              <span className={`${chipClasses('warn')} me-2`}>{t(`flag_${c.flag}`)}</span>
              <span dir="auto">{c.excerpt}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Dialog>
  );
}
