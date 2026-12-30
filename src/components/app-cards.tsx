'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { Button } from './ui/button';
import { CARD } from './ui/card';
import { Chip, type ChipTone } from './ui/chip';
import { CHECK, HINT, INPUT, LABEL } from './ui/field';
import { Icon } from './ui/icons';

interface EventView {
  title: string;
  /** Local times of the person: `YYYY-MM-DDTHH:mm`, or a date for an all-day event. */
  start: string;
  end: string;
  allDay: boolean;
  location: string | null;
  description: string | null;
  guests: string[];
}
/** API `AppAction` (API-265). */
export interface AppCardView {
  id: string;
  messageId: string;
  kind: 'event_create' | 'event_update' | 'event_cancel';
  state: 'open' | 'sending' | 'done' | 'failed' | 'unclear' | 'changed' | 'discarded' | 'expired';
  version: number;
  provider: 'microsoft' | 'google';
  address: string;
  timeZone: string;
  scope: 'one' | 'all';
  repeats: boolean;
  gone: boolean;
  event: EventView | null;
  before: EventView | null;
}

/** The cards of a conversation; read again whenever an answer is finished (`finished` counts them). */
export function useAppCards(threadId: string, finished: number) {
  const locale = useLocale() as Locale;
  const [cards, setCards] = useState<AppCardView[]>([]);
  useEffect(() => {
    let left = false;
    void api<{ items: AppCardView[] }>(locale, `/app-actions?threadId=${threadId}`).then((res) => {
      if (res.ok && !left) setCards(res.data.items);
    });
    return () => {
      left = true;
    };
  }, [locale, threadId, finished]);
  const change = useCallback(
    (next: AppCardView) => setCards((all) => all.map((c) => (c.id === next.id ? next : c))),
    [],
  );
  return { cards, change };
}

const TONES: Record<AppCardView['state'], ChipTone> = {
  open: 'accent',
  sending: 'info',
  done: 'ok',
  failed: 'err',
  unclear: 'warn',
  changed: 'warn',
  discarded: 'neutral',
  expired: 'neutral',
};

/** RULE-153: everything that will happen is on the card, and nothing happens before Confirm. */
export function AppCard({ card, onChange }: { card: AppCardView; onChange: (next: AppCardView) => void }) {
  const t = useTranslations('appCards');
  const locale = useLocale() as Locale;
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = card.state === 'open';

  async function call(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<boolean> {
    setBusy(true);
    setError(null);
    const res = await api<AppCardView>(locale, `/app-actions/${card.id}${path}`, { method, body });
    if (res.ok) onChange(res.data);
    else {
      setError(res.problem.title);
      // Another window may have changed or used the card: show what it is now.
      const now = await api<AppCardView>(locale, `/app-actions/${card.id}`);
      if (now.ok) onChange(now.data);
    }
    setBusy(false);
    return res.ok;
  }

  const shown = card.state === 'changed' && !card.gone ? card.before : card.event;
  return (
    <section
      className={`${CARD} mt-3 max-w-xl p-4 text-sm`}
      aria-labelledby={`${id}-title`}
      data-testid="app-card"
      data-state={card.state}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Icon name="calendar" size={18} className="text-accent" />
        <h3 id={`${id}-title`} className="font-semibold">
          {t(card.kind)}
        </h3>
        <Chip tone={TONES[card.state]}>{t(`state_${card.state}`)}</Chip>
      </div>
      <p className={HINT}>
        {t('account')} <bdi dir="ltr">{card.address}</bdi>
      </p>
      {editing && open && card.event ? (
        <EditForm
          event={card.event}
          withText={card.kind === 'event_create'}
          busy={busy}
          onCancel={() => setEditing(false)}
          onSave={(patch) =>
            void call('', 'PATCH', { version: card.version, ...patch }).then((ok) => ok && setEditing(false))
          }
        />
      ) : shown ? (
        <Details
          event={shown}
          before={card.kind === 'event_update' && card.state !== 'changed' ? card.before : null}
          zone={card.timeZone}
        />
      ) : null}
      {card.state !== 'open' && card.state !== 'done' ? (
        <p className="mt-3 text-mute">{t(card.gone ? 'help_gone' : `help_${card.state}`)}</p>
      ) : null}
      {open && card.repeats && !editing ? (
        <fieldset className="mt-3">
          <legend className={LABEL}>{t('repeats')}</legend>
          {(['one', 'all'] as const).map((scope) => (
            <label key={scope} className="mt-1 flex items-center gap-2">
              <input
                {...nonCredentialInputProps}
                type="radio"
                name={`${id}-scope`}
                className={CHECK}
                checked={card.scope === scope}
                disabled={busy}
                onChange={() => void call('', 'PATCH', { version: card.version, scope })}
              />
              {t(`scope_${scope}`)}
            </label>
          ))}
        </fieldset>
      ) : null}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      {open && !editing ? (
        <>
          {card.event?.guests.length ? <p className={HINT}>{t('guestsTold')}</p> : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={card.kind === 'event_cancel' ? 'danger-solid' : 'primary'}
              loading={busy}
              onClick={() => void call('/confirm', 'POST', { version: card.version })}
            >
              {t(card.kind === 'event_cancel' ? 'confirmCancel' : 'confirm')}
            </Button>
            {card.kind === 'event_cancel' ? null : (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => setEditing(true)}>
                {t('edit')}
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void call('', 'DELETE')}>
              {t('discard')}
            </Button>
          </div>
        </>
      ) : null}
    </section>
  );
}

/** Local wall clock times need no zone of their own: they are formatted as they are written. */
function useWhen() {
  const t = useTranslations('appCards');
  const format = useFormatter();
  return (e: EventView) => {
    const at = (value: string) => new Date(`${value.length === 10 ? `${value}T00:00` : value}Z`);
    const day = (value: string) => format.dateTime(at(value), { dateStyle: 'full', timeZone: 'UTC' });
    const time = (value: string) => format.dateTime(at(value), { timeStyle: 'short', timeZone: 'UTC' });
    if (e.allDay)
      return `${e.start === e.end ? day(e.start) : `${day(e.start)} – ${day(e.end)}`} (${t('allDay')})`;
    const same = e.start.slice(0, 10) === e.end.slice(0, 10);
    return `${day(e.start)}, ${time(e.start)} – ${same ? '' : `${day(e.end)}, `}${time(e.end)}`;
  };
}

function Details({ event, before, zone }: { event: EventView; before: EventView | null; zone: string }) {
  const t = useTranslations('appCards');
  const when = useWhen();
  const rows: [string, string, string | null][] = [
    ['title', event.title, before?.title ?? null],
    ['when', when(event), before ? when(before) : null],
    ['location', event.location ?? '', before ? (before.location ?? '') : null],
    ['guests', event.guests.join(', '), before ? before.guests.join(', ') : null],
    ['description', before ? '' : (event.description ?? ''), null],
  ];
  return (
    <dl className="mt-3 space-y-2">
      {rows.map(([key, value, old]) =>
        value || (old !== null && old !== value) ? (
          <div key={key} className="grid gap-x-3 sm:grid-cols-[6rem_1fr]">
            <dt className="text-mute">{t(key)}</dt>
            <dd className="min-w-0 break-words whitespace-pre-line">
              {old !== null && old !== value ? (
                <>
                  <del className="block text-mute">
                    <bdi>{old || t('empty')}</bdi>
                  </del>
                  <ins className="block font-medium no-underline">
                    <bdi>{value || t('empty')}</bdi>
                  </ins>
                </>
              ) : (
                <bdi>{value}</bdi>
              )}
              {key === 'when' ? (
                <span className="block text-xs text-mute">
                  <bdi dir="ltr">{zone}</bdi>
                </span>
              ) : null}
            </dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}

function EditForm({
  event,
  withText,
  busy,
  onSave,
  onCancel,
}: {
  event: EventView;
  withText: boolean;
  busy: boolean;
  onSave: (patch: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('appCards');
  const id = useId();
  const [allDay, setAllDay] = useState(event.allDay);

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    onSave({
      title: text('title'),
      allDay,
      start: text('start'),
      end: text('end'),
      location: text('location') || null,
      ...(withText ? { description: text('description') || null } : {}),
      guests: text('guests')
        .split(/[\s,;،]+/u)
        .filter(Boolean),
    });
  }
  const at = (value: string, time: string) =>
    allDay ? value.slice(0, 10) : `${value.slice(0, 10)}T${value.slice(11) || time}`;
  const field = (name: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <div>
      <label htmlFor={`${id}-${name}`} className={LABEL}>
        {t(name)}
      </label>
      <input
        {...nonCredentialInputProps}
        {...props}
        id={`${id}-${name}`}
        name={name}
        className={`mt-1 ${INPUT}`}
      />
    </div>
  );
  const type = allDay ? 'date' : 'datetime-local';
  return (
    <form {...nonCredentialFormProps} onSubmit={save} className="mt-3 space-y-3" data-testid="app-card-edit">
      {field('title', { required: true, maxLength: 200, defaultValue: event.title, dir: 'auto' })}
      <label className="flex items-center gap-2">
        <input
          {...nonCredentialInputProps}
          type="checkbox"
          className={CHECK}
          checked={allDay}
          onChange={(e) => setAllDay(e.target.checked)}
        />
        {t('allDay')}
      </label>
      <div key={type} className="grid gap-3 sm:grid-cols-2">
        {field('start', { type, required: true, defaultValue: at(event.start, '09:00') })}
        {field('end', { type, required: true, defaultValue: at(event.end, '10:00') })}
      </div>
      {field('location', { maxLength: 300, defaultValue: event.location ?? '', dir: 'auto' })}
      {field('guests', { defaultValue: event.guests.join(', '), dir: 'ltr' })}
      <p className={HINT}>{t('guestsHelp')}</p>
      {withText ? (
        <div>
          <label htmlFor={`${id}-description`} className={LABEL}>
            {t('description')}
          </label>
          <textarea
            {...nonCredentialInputProps}
            id={`${id}-description`}
            name="description"
            rows={3}
            maxLength={4000}
            dir="auto"
            defaultValue={event.description ?? ''}
            className={`mt-1 ${INPUT}`}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={busy}>
          {t('save')}
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onCancel}>
          {t('back')}
        </Button>
      </div>
    </form>
  );
}
