'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import { taskText } from '@/lib/entry-text';
import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import type { DayCalendar, DayEntry } from '@/lib/my-day';
import { localParts, zonedToUtc } from '@/lib/time/local';

import { api } from './api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { Button } from './ui/button';
import { CHECK, HINT, INPUT, LABEL, SELECT } from './ui/field';
import { SegmentedControl } from './ui/segmented-control';

/** `datetime-local` value (the person's zone) as an instant, also on the nights when clocks change. */
export function localInputToIso(value: string, timeZone: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return null;
  const [, year, month, day, hour, minute] = m.map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  return zonedToUtc({ year, month, day, hour, minute }, timeZone).toISOString();
}
export function isoToLocalInput(iso: string | null, timeZone: string): string {
  if (!iso) return '';
  const p = localParts(new Date(iso), timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** What the box understood, or an entry to change. */
export interface EntryDraft {
  kind: 'task' | 'reminder';
  text: string;
  dueAt: string | null;
  /** Other readings of the time (RULE-032). */
  alternatives: string[];
  ambiguous: boolean;
  voice: boolean;
}
type SavedEntry = { kind: 'task' | 'reminder'; id: string };

const hasPassed = (iso: string) => Date.parse(iso) <= Date.now();
const NOTICES = [15, 60, 1440] as const;

/** RULE-189: one form for a new entry and for a change. Nothing is saved before Save. */
export function EntryForm({
  entry = null,
  draft = null,
  timeZone,
  calendars,
  onSaved,
  onCancel,
}: {
  entry?: DayEntry | null;
  draft?: EntryDraft | null;
  timeZone: string;
  calendars: DayCalendar[];
  onSaved: (saved: SavedEntry) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('myDay');
  const locale = useLocale() as Locale;
  const id = useId();
  const [start] = useState(() => {
    const at = entry ? (entry.reminder?.dueAt ?? entry.at) : (draft?.dueAt ?? null);
    return {
      ...(draft ? taskText(draft.text) : { title: entry?.title ?? '', details: entry?.details ?? null }),
      when: isoToLocalInput(at, timeZone),
    };
  });
  const [kind, setKind] = useState<'task' | 'reminder'>(
    entry ? (entry.kind === 'reminder' ? 'reminder' : 'task') : (draft?.kind ?? 'task'),
  );
  const [when, setWhen] = useState(start.when);
  const [notices, setNotices] = useState<number[]>(entry?.reminder?.advanceNotices ?? []);
  const linked = entry?.calendar?.connectionId ?? null;
  const [calendar, setCalendar] = useState<string | null>(linked);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = calendars[0];
  const full = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    dateStyle: 'full',
    timeStyle: 'short',
    hourCycle: 'h23',
    timeZone,
  });
  const options = draft?.dueAt && draft.alternatives.length > 0 ? [draft.dueAt, ...draft.alternatives] : [];
  const chosen = localInputToIso(when, timeZone);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (name: string) => String(data.get(name) ?? '').trim();
    const moved = when !== start.when || !entry;
    if (!text('title')) return setError(t('titleNeeded'));
    if (kind === 'reminder' && !chosen) return setError(t('timeNeeded'));
    // EC-379: a new time must be ahead. An old entry keeps the time it has.
    if (moved && chosen && hasPassed(chosen)) return setError(t('inPast'));
    const wanted = chosen ? calendar : null;
    const body = {
      ...(kind === 'reminder'
        ? { text: text('title'), advanceNotices: notices }
        : {
            title: text('title'),
            details: text('details') || null,
            assignee: text('assignee') || null,
            priority: text('priority'),
          }),
      ...(moved && (chosen || entry) ? { dueAt: chosen } : {}),
      ...(wanted === linked ? {} : { calendarConnectionId: wanted }),
      ...(!entry && kind === 'task' && draft?.voice ? { createdVia: 'voice' } : {}),
    };
    setBusy(true);
    setError(null);
    const res = await api<{ id: string }>(locale, `/${kind}s${entry ? `/${entry.id}` : ''}`, {
      method: entry ? 'PATCH' : 'POST',
      body,
      headers: entry ? undefined : { 'Idempotency-Key': crypto.randomUUID() },
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) onSaved({ kind, id: res.data.id });
    else setError(res ? (res.problem.detail ?? res.problem.title) : t('failed'));
  }

  return (
    <form
      {...nonCredentialFormProps}
      noValidate
      onSubmit={(e) => void save(e)}
      className="space-y-4"
      data-testid="entry-form"
    >
      {entry ? null : (
        <SegmentedControl
          name="kind"
          size="sm"
          label={t('kindLabel')}
          options={[
            { value: 'reminder', label: t('kind_reminder') },
            { value: 'task', label: t('kind_task') },
          ]}
          value={kind}
          onChange={setKind}
        />
      )}
      <div>
        <label htmlFor={`${id}-title`} className={LABEL}>
          {t('title')}
        </label>
        <input
          {...nonCredentialInputProps}
          id={`${id}-title`}
          name="title"
          dir="auto"
          maxLength={kind === 'reminder' ? 500 : 300}
          defaultValue={start.title}
          className={`mt-1 ${INPUT}`}
        />
      </div>
      {options.length > 0 ? (
        <fieldset>
          <legend className={LABEL}>{t('whichTime')}</legend>
          {options.map((o) => (
            <label key={o} className="mt-1.5 flex items-center gap-2 text-sm">
              <input
                {...nonCredentialInputProps}
                type="radio"
                name="option"
                className={CHECK}
                checked={chosen === o}
                onChange={() => setWhen(isoToLocalInput(o, timeZone))}
              />
              <bdi>{full.format(new Date(o))}</bdi>
            </label>
          ))}
        </fieldset>
      ) : null}
      <div>
        <label htmlFor={`${id}-when`} className={LABEL}>
          {t(kind === 'reminder' ? 'when' : 'whenOptional')}
        </label>
        <input
          {...nonCredentialInputProps}
          id={`${id}-when`}
          type="datetime-local"
          value={when}
          onChange={(e) => setWhen(e.target.value)}
          className={`mt-1 ${INPUT}`}
        />
        {chosen ? (
          <p className={HINT} data-testid="entry-when">
            <bdi>{full.format(new Date(chosen))}</bdi>
            {draft?.ambiguous ? ` · ${t('checkTime')}` : null}
          </p>
        ) : null}
      </div>
      {kind === 'reminder' ? (
        <fieldset>
          <legend className={LABEL}>{t('before')}</legend>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {NOTICES.map((n) => (
              <label key={n} className="flex items-center gap-2">
                <input
                  {...nonCredentialInputProps}
                  type="checkbox"
                  className={CHECK}
                  checked={notices.includes(n)}
                  onChange={(e) =>
                    setNotices((list) => (e.target.checked ? [...list, n] : list.filter((x) => x !== n)))
                  }
                />
                {t(`before_${n}`)}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <>
          <div>
            <label htmlFor={`${id}-details`} className={LABEL}>
              {t('details')}
            </label>
            <textarea
              {...nonCredentialInputProps}
              id={`${id}-details`}
              name="details"
              rows={3}
              dir="auto"
              maxLength={20_000}
              defaultValue={start.details ?? ''}
              className={`mt-1 ${INPUT}`}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={`${id}-assignee`} className={LABEL}>
                {t('assignee')}
              </label>
              <input
                {...nonCredentialInputProps}
                id={`${id}-assignee`}
                name="assignee"
                dir="auto"
                maxLength={200}
                defaultValue={entry?.assignee ?? ''}
                className={`mt-1 ${INPUT}`}
              />
            </div>
            <div>
              <label htmlFor={`${id}-priority`} className={LABEL}>
                {t('priority')}
              </label>
              <select
                {...nonCredentialInputProps}
                id={`${id}-priority`}
                name="priority"
                defaultValue={entry?.priority ?? 'medium'}
                className={`mt-1 ${SELECT}`}
              >
                {(['high', 'medium', 'low'] as const).map((p) => (
                  <option key={p} value={p}>
                    {t(`priority_${p}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </>
      )}
      {first ? (
        <div>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              {...nonCredentialInputProps}
              type="checkbox"
              className={CHECK}
              disabled={!chosen}
              checked={Boolean(chosen) && calendar !== null}
              onChange={(e) => setCalendar(e.target.checked ? (linked ?? first.id) : null)}
            />
            {t('alsoCalendar')}
          </label>
          {chosen && calendar !== null ? (
            calendars.length > 1 ? (
              <select
                {...nonCredentialInputProps}
                aria-label={t('whichCalendar')}
                value={calendar}
                onChange={(e) => setCalendar(e.target.value)}
                className={`mt-2 ${SELECT}`}
              >
                {calendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {`${t(`app_${c.provider}`)} · ${c.address}`}
                  </option>
                ))}
              </select>
            ) : (
              <p className={HINT}>
                {t(`app_${first.provider}`)} · <bdi dir="ltr">{first.address}</bdi>
              </p>
            )
          ) : null}
          <p className={HINT}>{t(chosen ? 'alsoCalendarHelp' : 'alsoCalendarNoDate')}</p>
        </div>
      ) : null}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>
          {t('save')}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}
