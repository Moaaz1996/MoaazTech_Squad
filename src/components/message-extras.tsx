'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { api } from './api-client';
import type { CitationView, KnowledgeChoice, KnowledgeQuestionView } from './chat-types';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { Button, buttonClasses } from './ui/button';
import { chipClasses } from './ui/chip';
import { Dialog } from './ui/dialog';
import { CHECK, INPUT, LABEL, LINK } from './ui/field';
import { Icon } from './ui/icons';
import { useAppPath } from './use-app-path';

/** "Sources used" under an answer (FR-021, RULE-014): KB items, documents and web pages with access dates. */
const SOURCE_NAMES = {
  web: 'sourceWeb',
  kb: 'sourceKb',
  document: 'sourceDocument',
  mail: 'sourceMail',
  meeting: 'sourceMeeting',
} as const;

export function SourcesList({ citations }: { citations: CitationView[] }) {
  const t = useTranslations('chat');
  const format = useFormatter();
  const id = useId();
  const path = useAppPath();
  if (citations.length === 0) return null;
  let web = 0;
  let kb = 0;
  let doc = 0;
  return (
    <section aria-labelledby={id} className="mt-3 border-t border-line pt-2 text-xs" data-testid="sources">
      <h3 id={id} className="font-sans text-xs font-semibold text-ink">
        {t('sourcesUsed')}
      </h3>
      <ol className="mt-1 space-y-1">
        {citations.map((c, i) => {
          if (c.kind === 'expertise') {
            // RULE-147: customers never learn more about the training than this line.
            return (
              <li key={i} className="text-mute">
                <span className="rounded-chip bg-surface px-1.5 font-medium">
                  {t('sourceExpertise', { agent: c.title })}
                </span>
              </li>
            );
          }
          const label = {
            web: () => `W${++web}`,
            kb: () => `KB${++kb}`,
            document: () => `D${++doc}`,
            mail: () => c.title.split(' ', 1).join(''),
            meeting: () => c.title.split(' ', 1).join(''),
          }[c.kind]();
          // A mail or a meeting keeps the number that the answer gave it; it stands before the name.
          const title =
            c.kind === 'mail' || c.kind === 'meeting'
              ? c.title.slice(label.length + 1) || t(c.kind === 'mail' ? 'noSubject' : 'noTitle')
              : c.title;
          return (
            <li key={i} className="flex flex-wrap items-baseline gap-1 text-mute">
              <bdi dir="ltr" className="font-mono">
                [{label}]
              </bdi>
              <span className="rounded-chip bg-surface px-1.5 font-medium">{t(SOURCE_NAMES[c.kind])}</span>
              {c.kind === 'meeting' && c.url ? (
                <Link
                  href={path(`/meetings/${c.url.split('/').pop() ?? ''}`)}
                  className="text-accent underline"
                >
                  <bdi>{title}</bdi>
                </Link>
              ) : c.url ? (
                <a
                  href={c.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="break-all text-accent underline"
                >
                  <bdi>{title}</bdi>
                </a>
              ) : (
                <bdi className="break-all">{title}</bdi>
              )}
              {c.accessedAt ? (
                <span>
                  ({t('accessed', { date: format.dateTime(new Date(c.accessedAt), { dateStyle: 'medium' }) })}
                  )
                </span>
              ) : null}
              {c.stale ? <span className={chipClasses('warn')}>{t('staleSource')}</span> : null}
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
  const path = useAppPath();
  const locale = useLocale() as Locale;
  const ids = useId();
  const [rating, setRating] = useState(initial);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string; proposal?: boolean } | null>(null);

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
        className={`press inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium ${rating === 'good' ? 'border-ok bg-ok-bg text-ok' : 'border-line bg-surface text-mute hover:border-accent hover:text-ink'}`}
      >
        {t('rateGood')}
      </button>
      <button
        type="button"
        aria-pressed={rating === 'needs_correction'}
        onClick={() => setOpen(true)}
        className={`press inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium ${rating === 'needs_correction' ? 'border-warn bg-warn-bg text-warn' : 'border-line bg-surface text-mute hover:border-accent hover:text-ink'}`}
      >
        {t('rateNeedsCorrection')}
      </button>
      {note ? (
        <span role="status" className={note.kind === 'error' ? 'text-err' : 'text-ok'}>
          {note.text}{' '}
          {note.proposal ? (
            <Link href={path('/knowledge/suggestions')} className={LINK}>
              {t('openProposals')}
            </Link>
          ) : null}
        </span>
      ) : null}
      <Dialog open={open} onClose={() => setOpen(false)} title={t('correctionTitle')}>
        <form
          {...nonCredentialFormProps}
          className="text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const correction = String(data.get('correction') ?? '').trim();
            void save({
              rating: 'needs_correction',
              ...(correction ? { correction, scope: String(data.get('scope')) } : {}),
            }).then((ok) => ok && setOpen(false));
          }}
        >
          <label htmlFor={`${ids}-text`} className={LABEL}>
            {t('correctionLabel')}
          </label>
          <textarea
            {...nonCredentialInputProps}
            id={`${ids}-text`}
            name="correction"
            rows={4}
            maxLength={8000}
            dir="auto"
            className={`mt-1 ${INPUT}`}
            data-testid="correction-text"
          />
          <fieldset className="mt-4">
            <legend className="font-medium">{t('correctionScope')}</legend>
            <label className="mt-2 flex items-center gap-2">
              <input
                {...nonCredentialInputProps}
                type="radio"
                name="scope"
                value="agent"
                className={CHECK}
                defaultChecked
              />
              {t('scopeAgent')}
            </label>
            <label className="mt-2 flex items-center gap-2">
              <input
                {...nonCredentialInputProps}
                type="radio"
                name="scope"
                value="shared"
                className={CHECK}
              />
              {t('scopeShared')}
            </label>
          </fieldset>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit">{t('correctionSubmit')}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

const CHOICE_KEY = { keep_old: 'keepOld', use_new: 'useNew', keep_both: 'keepBoth' } as const;
const CHOICES = (Object.keys(CHOICE_KEY) as KnowledgeChoice[]).map((choice) => ({
  choice,
  key: CHOICE_KEY[choice],
}));

/**
 * CR-009 (US-062, RULE-078, D-8): the one card under an agent reply listing every repeat or contradiction of the
 * owner's statements (up to 5), each line with its own Keep old / Use new / Keep both (API-112). A decided line
 * shows the choice and loses its buttons; an expired one says so; more than 5 → how many wait on Suggestions.
 */
export function KnowledgeQuestions({
  questions,
  more,
  onAnswered,
}: {
  questions: KnowledgeQuestionView[];
  more: number;
  onAnswered: () => Promise<void> | void;
}) {
  const t = useTranslations('chat');
  const path = useAppPath();
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const id = useId();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  if (questions.length === 0 && more === 0) return null;
  const label = (choice: KnowledgeChoice) => t(CHOICE_KEY[choice]);

  async function answer(q: KnowledgeQuestionView, choice: KnowledgeChoice) {
    setBusy(q.proposalId);
    setNote(null);
    const res = await api(locale, `/kb/proposals/${q.proposalId}/answer`, {
      method: 'POST',
      body: { choice },
    });
    setBusy(null);
    setNote(
      res.ok
        ? { kind: 'ok', text: t('knowledgeSaved', { choice: label(choice) }) }
        : { kind: 'error', text: res.problem.title },
    );
    await onAnswered();
  }

  return (
    <section
      aria-labelledby={id}
      className="relative mt-3 animate-card-in overflow-hidden rounded-[18px] border border-warn/35 bg-warn-bg px-4 py-3 ps-5 text-sm text-ink before:absolute before:inset-y-0 before:start-0 before:w-1 before:bg-brand-gradient"
      data-testid="knowledge-card"
    >
      <h3 id={id} className="flex items-center gap-2 text-[15px] font-semibold">
        <Icon name="knowledge" size={18} className="text-warn" />
        {t('knowledgeTitle')}
      </h3>
      <ol className="mt-1">
        {questions.map((q) => (
          <li
            key={q.proposalId}
            data-testid="knowledge-question"
            data-status={q.status}
            className="mt-2 border-t border-dashed border-warn/35 pt-2 first:border-t-0"
          >
            <p className="break-words" dir="auto">
              {t(q.flag === 'conflict' ? 'knowledgeConflict' : 'knowledgeDuplicate', {
                existing: q.existingText,
              })}
            </p>
            <p className="mt-1 break-words text-mute" dir="auto">
              {t('knowledgeYouSaid', { new: q.newText })}
            </p>
            {q.status === 'pending' ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {CHOICES.map(({ choice, key }) => (
                  <button
                    key={choice}
                    type="button"
                    disabled={busy === q.proposalId}
                    onClick={() => void answer(q, choice)}
                    className={buttonClasses(choice === 'use_new' ? 'primary' : 'secondary', 'xs')}
                  >
                    {t(key)}
                  </button>
                ))}
                <span className="text-xs text-mute">
                  {t.rich('knowledgeWaits', {
                    date: format.dateTime(new Date(q.expiresAt), { dateStyle: 'medium' }),
                    bdi: (chunks) => <bdi>{chunks}</bdi>,
                  })}
                </span>
              </div>
            ) : q.status === 'expired' ? (
              <p className="mt-1 text-xs font-medium text-ink" data-testid="knowledge-state">
                {t('knowledgeExpired')}
              </p>
            ) : q.choice ? (
              <p className="mt-1 text-xs font-medium text-ok" data-testid="knowledge-state">
                {t('knowledgeChoice', { choice: label(q.choice) })}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
      {more > 0 ? (
        <p className="mt-3 text-xs text-ink" data-testid="knowledge-more">
          {t('knowledgeMore', { count: more })}{' '}
          <Link href={path('/knowledge/suggestions')} className={LINK}>
            {t('knowledgeMoreLink')}
          </Link>
        </p>
      ) : null}
      {note ? (
        <p
          role="status"
          className={`mt-2 text-xs font-medium ${note.kind === 'error' ? 'text-err' : 'text-ok'}`}
        >
          {note.text}
        </p>
      ) : null}
    </section>
  );
}
