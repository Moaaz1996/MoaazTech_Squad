'use client';

import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

interface Pending {
  name: string;
  mode: 'upload' | 'restore';
  resolve: (replace: boolean) => void;
}

/**
 * ENH-005: a document with the same file name already exists (409 DOCUMENT_NAME_EXISTS). `ask()` resolves true
 * when the owner chooses Replace, false for Cancel (Escape or the Cancel button).
 */
export function useNameConflict(): {
  ask: (name: string, mode: 'upload' | 'restore') => Promise<boolean>;
  dialog: ReactNode;
} {
  const t = useTranslations('nameConflict');
  const [pending, setPending] = useState<Pending | null>(null);

  function answer(replace: boolean) {
    pending?.resolve(replace);
    setPending(null);
  }

  return {
    ask: (name, mode) => new Promise<boolean>((resolve) => setPending({ name, mode, resolve })),
    dialog: (
      <Dialog
        open={pending !== null}
        onClose={() => answer(false)}
        title={t('title')}
        testId="name-conflict"
        description={
          pending ? (
            <>
              <span className="block text-ink">
                {/* FSI … PDI isolate the file name's direction from the sentence around it (Arabic and Latin). */}
                {t('body', { name: `\u2068${pending.name}\u2069` })}
              </span>
              <span className="mt-2 block">
                {t(pending.mode === 'upload' ? 'replaceHint' : 'restoreHint')}
              </span>
            </>
          ) : null
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => answer(false)} data-testid="name-conflict-cancel">
              {t('cancel')}
            </Button>
            <Button onClick={() => answer(true)} data-testid="name-conflict-replace">
              {t('replace')}
            </Button>
          </>
        }
      />
    ),
  };
}
