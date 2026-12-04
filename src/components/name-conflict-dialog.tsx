'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';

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
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (pending) ref.current?.showModal();
    else ref.current?.close();
  }, [pending]);

  function answer(replace: boolean) {
    pending?.resolve(replace);
    setPending(null);
  }

  return {
    ask: (name, mode) => new Promise<boolean>((resolve) => setPending({ name, mode, resolve })),
    dialog: (
      <dialog
        ref={ref}
        aria-labelledby="name-conflict-title"
        aria-describedby="name-conflict-body"
        onCancel={(e) => {
          e.preventDefault();
          answer(false);
        }}
        className="max-w-md rounded-lg p-0 backdrop:bg-slate-900/40"
        data-testid="name-conflict"
      >
        {pending ? (
          <div className="p-5">
            <h2 id="name-conflict-title" className="text-lg font-semibold">
              {t('title')}
            </h2>
            <p id="name-conflict-body" className="mt-2 text-sm text-slate-800">
              {/* FSI … PDI isolate the file name's direction from the sentence around it (Arabic and Latin). */}
              {t('body', { name: `⁨${pending.name}⁩` })}
            </p>
            <p className="mt-2 text-sm text-slate-700">
              {t(pending.mode === 'upload' ? 'replaceHint' : 'restoreHint')}
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => answer(false)}
                className="rounded-md border border-slate-300 px-4 py-2"
                data-testid="name-conflict-cancel"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={() => answer(true)}
                className="rounded-md bg-brand-700 px-4 py-2 font-semibold text-white"
                data-testid="name-conflict-replace"
              >
                {t('replace')}
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    ),
  };
}
