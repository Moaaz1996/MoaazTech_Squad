'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import type { DayCalendar } from '@/lib/my-day';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { Button } from './ui/button';
import { CARD } from './ui/card';
import { Chip, type ChipTone } from './ui/chip';
import { HINT, LINK } from './ui/field';
import { Icon } from './ui/icons';
import { useAppPath } from './use-app-path';

interface CardEntry {
  kind: 'task' | 'reminder';
  title: string;
  details: string | null;
  at: string | null;
}
/** API `DayCard` (API-280). */
interface DayCardView {
  id: string;
  messageId: string;
  kind: 'add' | 'change' | 'done' | 'delete';
  state: 'open' | 'sending' | 'done' | 'failed' | 'unclear' | 'changed' | 'discarded' | 'expired';
  timeZone: string;
  entry: CardEntry | null;
  before: CardEntry | null;
  calendars: DayCalendar[];
  link: string | null;
}

const TONES: Record<DayCardView['state'], ChipTone> = {
  open: 'accent',
  sending: 'info',
  done: 'ok',
  failed: 'err',
  unclear: 'warn',
  changed: 'warn',
  discarded: 'neutral',
  expired: 'neutral',
};

/** What the Coordinator prepared in this conversation; read again when an answer is finished or the window is shown again (EC-389). */
export function useDayCards(threadId: string, finished: number) {
  const locale = useLocale() as Locale;
  const [cards, setCards] = useState<DayCardView[]>([]);
  useEffect(() => {
    let left = false;
    const read = () => {
      if (document.visibilityState !== 'visible') return;
      void api<{ items: DayCardView[] }>(locale, `/day-cards?threadId=${threadId}`).then((res) => {
        if (res.ok && !left) setCards(res.data.items);
      });
    };
    read();
    document.addEventListener('visibilitychange', read);
    return () => {
      left = true;
      document.removeEventListener('visibilitychange', read);
    };
  }, [locale, threadId, finished]);
  const change = useCallback(
    (next: DayCardView) => setCards((all) => all.map((c) => (c.id === next.id ? next : c))),
    [],
  );
  return { cards, change };
}

/** RULE-191: a new, changed, done or deleted entry; nothing is saved before Confirm. */
export function DayCard({ card, onChange }: { card: DayCardView; onChange: (next: DayCardView) => void }) {
  const t = useTranslations('dayCards');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const appPath = useAppPath();
  const id = useId();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = card.state === 'open';

  async function press(name: string, calendarConnectionId?: string): Promise<void> {
    setBusy(name);
    setError(null);
    const res =
      name === 'discard'
        ? await api<DayCardView>(locale, `/day-cards/${card.id}`, { method: 'DELETE' })
        : await api<DayCardView>(locale, `/day-cards/${card.id}/confirm`, {
            method: 'POST',
            body: calendarConnectionId ? { calendarConnectionId } : {},
          });
    if (res.ok) onChange(res.data);
    else {
      setError(res.problem.title);
      const now = await api<DayCardView>(locale, `/day-cards/${card.id}`);
      if (now.ok) onChange(now.data);
    }
    setBusy(null);
  }

  const when = (entry: CardEntry) =>
    entry.at
      ? format.dateTime(new Date(entry.at), {
          dateStyle: 'full',
          timeStyle: 'short',
          timeZone: card.timeZone,
        })
      : t('noDate');
  const nameOf = (c: DayCalendar) =>
    (c.provider === 'google' ? 'Google' : 'Outlook') + (card.calendars.length > 1 ? ` (${c.address})` : '');
  return (
    <section
      className={`${CARD} mt-3 max-w-xl p-4 text-sm`}
      aria-labelledby={`${id}-title`}
      data-testid="day-card"
      data-state={card.state}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Icon name={card.kind === 'delete' ? 'trash' : 'calendar'} size={18} className="text-accent" />
        <h3 id={`${id}-title`} className="font-semibold">
          {t(card.kind)}
        </h3>
        <Chip tone={TONES[card.state]}>
          {t(card.state === 'done' ? `saved_${card.kind}` : `state_${card.state}`)}
        </Chip>
      </div>
      {card.entry ? (
        <div className="mt-3 space-y-1">
          <p className="font-medium break-words" dir="auto">
            {card.entry.title}
          </p>
          <p className="text-mute">
            {t(card.entry.kind)} · {when(card.entry)}
          </p>
          {card.entry.details ? (
            <p className="whitespace-pre-wrap break-words text-mute" dir="auto">
              {card.entry.details}
            </p>
          ) : null}
          {card.before ? (
            <p className="break-words text-mute">
              {t('before')} <bdi>{card.before.title}</bdi> · {when(card.before)}
            </p>
          ) : null}
        </div>
      ) : null}
      {card.state === 'done' ? null : <p className={`mt-3 ${HINT}`}>{t(`help_${card.state}`)}</p>}
      {error ? (
        <div className="mt-3">
          <FormMessage kind="error">{error}</FormMessage>
        </div>
      ) : null}
      {open ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            loading={busy === 'confirm'}
            disabled={busy !== null}
            onClick={() => void press('confirm')}
          >
            {t('confirm')}
          </Button>
          {card.calendars.map((c) => (
            <Button
              key={c.id}
              size="sm"
              variant="secondary"
              loading={busy === c.id}
              disabled={busy !== null}
              onClick={() => void press(c.id, c.id)}
            >
              {t('confirmWith', { calendar: nameOf(c) })}
            </Button>
          ))}
          <Button
            size="sm"
            variant="secondary"
            loading={busy === 'discard'}
            disabled={busy !== null}
            onClick={() => void press('discard')}
          >
            {t('discard')}
          </Button>
        </div>
      ) : null}
      {card.link ? (
        <p className="mt-3">
          <Link href={appPath(card.link)} className={LINK}>
            {t('open')}
          </Link>
        </p>
      ) : null}
    </section>
  );
}
