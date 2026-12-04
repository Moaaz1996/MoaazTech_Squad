'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { api } from './api-client';
import type { CitationView } from './chat-types';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';

/** "Sources used" under an answer (FR-021, RULE-014): KB items, documents and web pages with access dates. */
export function SourcesList({ citations }: { citations: CitationView[] }) {
  const t = useTranslations('chat');
  const format = useFormatter();
  const id = useId();
  if (citations.length === 0) return null;
  let web = 0;
  let kb = 0;
  let doc = 0;
  return (
    <section
      aria-labelledby={id}
      className="mt-2 border-t border-slate-200 pt-2 text-xs"
      data-testid="sources"
    >
      <h3 id={id} className="font-semibold text-slate-800">
        {t('sourcesUsed')}
      </h3>
      <ol className="mt-1 space-y-1">
        {citations.map((c, i) => {
          const label = c.kind === 'web' ? `W${++web}` : c.kind === 'kb' ? `KB${++kb}` : `D${++doc}`;
          return (
            <li key={i} className="flex flex-wrap items-baseline gap-1 text-slate-700">
              <bdi dir="ltr" className="font-mono">
                [{label}]
              </bdi>
              <span className="rounded bg-slate-100 px-1">
                {t(c.kind === 'web' ? 'sourceWeb' : c.kind === 'kb' ? 'sourceKb' : 'sourceDocument')}
              </span>
              {c.url ? (
                <a
                  href={c.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="break-all text-brand-700 underline"
                >
                  <bdi>{c.title}</bdi>
                </a>
              ) : (
                <bdi className="break-all">{c.title}</bdi>
              )}
              {c.accessedAt ? (
                <span>
                  ({t('accessed', { date: format.dateTime(new Date(c.accessedAt), { dateStyle: 'medium' }) })}
                  )
                </span>
              ) : null}
              {c.stale ? (
                <span className="rounded bg-amber-100 px-1 font-medium text-amber-950">
                  {t('staleSource')}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Good / Needs correction (US-048, RULE-048): a correction becomes a proposal the owner accepts later. */
export function RatingControls({
  messageId,
  rating: initial,
}: {
  messageId: string;
  rating: 'good' | 'needs_correction' | null;
}) {
  const t = useTranslations('chat');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [rating, setRating] = useState(initial);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string; proposal?: boolean } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  async function save(body: Record<string, unknown>) {
    const res = await api<{ rating: 'good' | 'needs_correction'; proposalId: string | null }>(
      locale,
      `/messages/${messageId}/rating`,
      { method: 'PUT', body },
    );
    if (!res.ok) {
      setNote({ kind: 'error', text: res.problem.title });
      return false;
    }
    setRating(res.data.rating);
    setNote(
      res.data.proposalId
        ? { kind: 'ok', text: t('correctionSaved'), proposal: true }
        : { kind: 'ok', text: res.data.rating === 'good' ? t('ratedGood') : t('ratedCorrection') },
    );
    return true;
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs" data-testid="rating">
      <span className="sr-only">{t('ratingLabel')}</span>
      <button
        type="button"
        aria-pressed={rating === 'good'}
        onClick={() => void save({ rating: 'good' })}
        className={`rounded-md border px-2 py-0.5 ${rating === 'good' ? 'border-green-700 bg-green-100 text-green-900' : 'border-slate-300 hover:bg-slate-50'}`}
      >
        {t('rateGood')}
      </button>
      <button
        type="button"
        aria-pressed={rating === 'needs_correction'}
        onClick={() => setOpen(true)}
        className={`rounded-md border px-2 py-0.5 ${rating === 'needs_correction' ? 'border-amber-700 bg-amber-100 text-amber-950' : 'border-slate-300 hover:bg-slate-50'}`}
      >
        {t('rateNeedsCorrection')}
      </button>
      {note ? (
        <span role="status" className={note.kind === 'error' ? 'text-red-800' : 'text-slate-700'}>
          {note.text}{' '}
          {note.proposal ? (
            <Link href="/knowledge/suggestions" className="text-brand-700 underline">
              {t('openProposals')}
            </Link>
          ) : null}
        </span>
      ) : null}
      <dialog
        ref={dialog}
        aria-labelledby={`${ids}-title`}
        onCancel={() => setOpen(false)}
        className="w-full max-w-md rounded-lg p-0 backdrop:bg-slate-900/40"
      >
        {open ? (
          <form
            {...nonCredentialFormProps}
            className="p-5 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const correction = String(data.get('correction') ?? '').trim();
              void save({
                rating: 'needs_correction',
                ...(correction
                  ? { correction, target: String(data.get('target')), scope: String(data.get('scope')) }
                  : {}),
              }).then((ok) => ok && setOpen(false));
            }}
          >
            <h2 id={`${ids}-title`} className="text-lg font-semibold">
              {t('correctionTitle')}
            </h2>
            <label htmlFor={`${ids}-text`} className="mt-3 block font-medium">
              {t('correctionLabel')}
            </label>
            <textarea
              {...nonCredentialInputProps}
              id={`${ids}-text`}
              name="correction"
              rows={4}
              maxLength={8000}
              dir="auto"
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2"
              data-testid="correction-text"
            />
            <fieldset className="mt-3">
              <legend className="font-medium">{t('correctionTarget')}</legend>
              <label className="mt-1 flex items-center gap-2">
                <input
                  {...nonCredentialInputProps}
                  type="radio"
                  name="target"
                  value="kb_item"
                  defaultChecked
                />{' '}
                {t('targetKb')}
              </label>
              <label className="mt-1 flex items-center gap-2">
                <input {...nonCredentialInputProps} type="radio" name="target" value="instruction_change" />{' '}
                {t('targetInstruction')}
              </label>
            </fieldset>
            <fieldset className="mt-3">
              <legend className="font-medium">{t('correctionScope')}</legend>
              <label className="mt-1 flex items-center gap-2">
                <input {...nonCredentialInputProps} type="radio" name="scope" value="agent" defaultChecked />{' '}
                {t('scopeAgent')}
              </label>
              <label className="mt-1 flex items-center gap-2">
                <input {...nonCredentialInputProps} type="radio" name="scope" value="shared" />{' '}
                {t('scopeShared')}
              </label>
            </fieldset>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md border border-slate-300 px-4 py-2"
              >
                {t('cancel')}
              </button>
              <button type="submit" className="rounded-md bg-brand-700 px-4 py-2 font-semibold text-white">
                {t('correctionSubmit')}
              </button>
            </div>
          </form>
        ) : null}
      </dialog>
    </div>
  );
}
