'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { useRouter } from '@/lib/i18n/navigation';
import { addDays, step, type CalendarTodo, type DayData, type DayEntry, type DayView } from '@/lib/my-day';
import { DAY_VIEWS } from '@/lib/my-day';
import type { Rows } from '@/lib/rows';

import { api } from './api-client';
import { AppCard, type AppCardView } from './app-cards';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { DayGrid } from './my-day-calendar';
import { EntryForm, type EntryDraft } from './my-day-form';
import { EntryRows, type RowActions, type Snooze } from './my-day-rows';
import { useAppPath } from './use-app-path';
import { Button } from './ui/button';
import { CARD, SectionTitle } from './ui/card';
import { Dialog } from './ui/dialog';
import { EmptyState } from './ui/empty-state';
import { CHECK, HINT, INPUT, LABEL } from './ui/field';
import { Icon } from './ui/icons';
import { SegmentedControl } from './ui/segmented-control';
import { useToast, useUndo } from './ui/toast';
import { usePages } from './ui/use-pages';
import { MicButton } from './voice-input';

export interface DayAddress {
  view: DayView;
  date: string;
  done: boolean;
  all: boolean;
}
/** Coming back to the page looks into the calendars again, but not at every change of the window. */
const LOOK_AGAIN_MS = 30_000;
type EntryRef = { kind: 'task' | 'reminder'; id: string };
/** An open window: an entry to change, or a card for a change of the connected calendar. */
type Open = { entry: DayEntry } | { card: AppCardView; todo: CalendarTodo | null };

/** CR-043 (US-183, US-185; RULE-189, RULE-190): one box, one list, one calendar for everything of the person's day. */
export function MyDay({
  data,
  address,
  rows: partRows,
  restore,
}: {
  data: DayData;
  address: DayAddress;
  /** How many entries a page of a part of the list shows. */
  rows: Rows;
  /** From the notice that an event was deleted in the calendar (EC-382). */
  restore: EntryRef | null;
}) {
  const t = useTranslations('myDay');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const path = useAppPath();
  const toast = useToast();
  const undo = useUndo();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const { view, date } = address;
  // The switch and the tick answer at once; the list follows when it has loaded.
  const [chosen, choose] = useOptimistic(address);

  const hrefOf = (next: Partial<DayAddress>) => {
    const to = { ...address, ...next };
    const query = new URLSearchParams({
      view: to.view,
      ...(to.view === 'list' ? {} : { date: to.date }),
      ...(to.done ? { done: '1' } : {}),
      ...(to.all ? { all: '1' } : {}),
    });
    return `${path('/my-day')}?${query}`;
  };
  const go = (next: Partial<DayAddress>) =>
    startTransition(() => {
      choose({ ...address, ...next });
      router.push(hrefOf(next), { scroll: false });
    });
  const refresh = () => startTransition(() => router.refresh());

  // RULE-190: a look into the connected calendars whenever the page is opened.
  // DEF-061: also when the person comes back to the open page, for example from the calendar on the phone.
  const looked = useRef(0);
  const hasCalendar = data.calendars.length > 0;
  useEffect(() => {
    if (!hasCalendar) return;
    const look = () => {
      if (document.visibilityState !== 'visible' || Date.now() - looked.current < LOOK_AGAIN_MS) return;
      const back = looked.current > 0;
      looked.current = Date.now();
      void api<{ lookedAt: string | null }>(locale, '/agenda/look', { method: 'POST' })
        .then((res) => {
          if (back || (res.ok && res.data.lookedAt)) startTransition(() => router.refresh());
        })
        .catch(() => undefined);
    };
    look();
    window.addEventListener('focus', look);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.removeEventListener('focus', look);
      document.removeEventListener('visibilitychange', look);
    };
  }, [hasCalendar, locale, router]);

  async function call(id: string, url: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown) {
    setBusy(id);
    const res = await api(locale, url, { method, body }).catch(() => null);
    setBusy(null);
    if (!res?.ok) toast(res ? (res.problem.detail ?? res.problem.title) : t('failed'), 'error');
    return Boolean(res?.ok);
  }

  /** Brings a deleted entry back; `calendar`: also into the calendar it was in. */
  async function bringBack({ kind, id }: EntryRef, calendar: string | null) {
    const ok =
      kind === 'task'
        ? await call(id, `/trash/task/${id}/restore`, 'POST')
        : await call(id, `/reminders/${id}/actions`, 'POST', { action: 'reopen' });
    if (!ok) return false;
    if (calendar) await call(id, `/${kind}s/${id}`, 'PATCH', { calendarConnectionId: calendar });
    toast(t('restored'));
    return true;
  }

  async function prepare(entry: DayEntry, action: 'change' | 'delete') {
    if (!entry.event) return;
    setBusy(entry.id);
    const { connectionId, eventId } = entry.event;
    const res = await api<AppCardView>(locale, '/agenda/event', {
      method: 'POST',
      body: { connectionId, eventId, action },
    }).catch(() => null);
    setBusy(null);
    if (res?.ok) setOpen({ card: res.data, todo: null });
    else toast(res ? (res.problem.detail ?? res.problem.title) : t('failed'), 'error');
  }

  async function tryAgain(todo: CalendarTodo) {
    setBusy(todo.id);
    const res = await api<{ card: AppCardView | null }>(locale, '/agenda/calendar', {
      method: 'POST',
      body: { kind: todo.kind, id: todo.id },
    }).catch(() => null);
    setBusy(null);
    if (res?.ok && res.data.card) setOpen({ card: res.data.card, todo });
    else refresh();
  }

  const actions: RowActions = {
    busy,
    edit: (entry) => (entry.event ? void prepare(entry, 'change') : setOpen({ entry })),
    toggle: async (entry) => {
      const { kind, id, done } = entry;
      const ok =
        kind === 'task'
          ? await call(id, `/tasks/${id}`, 'PATCH', { status: done ? 'todo' : 'done' })
          : await call(id, `/reminders/${id}/actions`, 'POST', { action: done ? 'reopen' : 'done' });
      if (ok) refresh();
    },
    snooze: async ({ id }, snooze: Snooze) => {
      if (await call(id, `/reminders/${id}/actions`, 'POST', { action: 'snooze', snooze })) refresh();
    },
    remove: async (entry) => {
      if (entry.kind === 'event') return prepare(entry, 'delete');
      const { kind, id, calendar } = entry;
      if (!(await call(id, `/${kind}s/${id}`, 'DELETE'))) return;
      refresh();
      undo({
        text: t('deleted'),
        focusId: 'my-day-list',
        onUndo: async () => {
          if (await bringBack({ kind, id }, calendar?.connectionId ?? null)) refresh();
        },
      });
    },
  };

  function closeCard(card: AppCardView, todo: CalendarTodo | null) {
    setOpen(null);
    // After the person's answer the entry and its event are compared once more.
    if (todo && card.state === 'done') void tryAgain(todo);
    else refresh();
  }

  const rows = (items: DayEntry[], withDate = false) => (
    <EntryRows items={items} timeZone={data.timeZone} withDate={withDate} actions={actions} />
  );
  return (
    <div aria-busy={pending || undefined}>
      {restore ? (
        <div
          className={`${CARD} mb-4 flex flex-wrap items-center gap-3 p-4`}
          role="status"
          data-testid="day-restore"
        >
          <p className="min-w-0 flex-1">{t('restoreText')}</p>
          <Button
            size="sm"
            loading={busy === restore.id}
            onClick={() => void bringBack(restore, null).then((ok) => ok && go({}))}
          >
            {t('restore')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => go({})}>
            {t('restoreNot')}
          </Button>
        </div>
      ) : null}
      <Box data={data} onSaved={refresh} />
      <Todo items={data.todo} busy={busy} onTry={(todo) => void tryAgain(todo)} />
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          name="view"
          size="sm"
          label={t('viewLabel')}
          options={DAY_VIEWS.map((value) => ({ value, label: t(`view_${value}`) }))}
          value={chosen.view}
          onChange={(next) => go({ view: next, all: false })}
        />
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input
            {...nonCredentialInputProps}
            type="checkbox"
            className={CHECK}
            checked={chosen.done}
            onChange={(e) => go({ done: e.target.checked })}
          />
          {t('showDone')}
        </label>
      </div>
      {view === 'list' ? null : (
        <div className="mt-4 flex items-center gap-1">
          {([-1, 1] as const).map((by) => (
            <Button
              key={by}
              size="sm"
              variant="ghost"
              aria-label={t(by < 0 ? 'previous' : 'next')}
              onClick={() => go({ date: step(view, date, by) })}
            >
              <Icon
                name="chevron"
                size={18}
                className={by < 0 ? '-scale-x-100 rtl:scale-x-100' : 'rtl:-scale-x-100'}
              />
            </Button>
          ))}
          <h2 className="min-w-0 flex-1 text-lg font-semibold" aria-live="polite" data-testid="day-period">
            <PeriodTitle view={view} date={date} from={data.from} to={data.to} />
          </h2>
          <Button
            size="sm"
            variant="secondary"
            disabled={date === data.today}
            onClick={() => go({ date: data.today })}
          >
            {t('today')}
          </Button>
        </div>
      )}
      {data.calendarFailed.length > 0 ? (
        <p role="status" className="mt-4 text-sm text-warn" data-testid="day-calendar-failed">
          {t('calendarFailed')} <bdi dir="ltr">{data.calendarFailed.join(', ')}</bdi>
        </p>
      ) : null}
      <div id="my-day-list" tabIndex={-1} className="mt-4 outline-none">
        {view === 'list' ? (
          <List
            data={data}
            rows={rows}
            partRows={partRows}
            onAll={address.all ? null : () => go({ all: true })}
          />
        ) : view === 'day' ? (
          data.items.length === 0 ? (
            <EmptyState icon="calendar">{t('dayEmpty')}</EmptyState>
          ) : (
            <div className={`${CARD} px-3 sm:px-4`}>{rows(data.items)}</div>
          )
        ) : (
          <DayGrid
            data={data}
            month={view === 'month' ? date.slice(0, 7) : null}
            hrefOf={(d) => hrefOf({ view: 'day', date: d })}
          />
        )}
      </div>
      {data.more ? <p className={HINT}>{t('tooMany')}</p> : null}
      {data.lookedAt ? <LookedAt at={data.lookedAt} timeZone={data.timeZone} /> : null}
      <Dialog
        open={open !== null}
        onClose={() => (open && 'card' in open ? closeCard(open.card, open.todo) : setOpen(null))}
        title={t(open && 'card' in open ? 'eventTitle' : 'editTitle')}
        testId="day-dialog"
      >
        {open && 'entry' in open ? (
          <EntryForm
            key={open.entry.id}
            entry={open.entry}
            timeZone={data.timeZone}
            calendars={data.calendars}
            onCancel={() => setOpen(null)}
            onSaved={() => {
              setOpen(null);
              toast(t('saved'));
              refresh();
            }}
          />
        ) : open ? (
          <AppCard
            key={open.card.id}
            card={open.card}
            startEditing={open.card.kind === 'event_update' && !open.todo}
            onChange={(card) => {
              if (card.state === 'done' || card.state === 'discarded') {
                if (card.state === 'done') toast(t('saved'));
                closeCard(card, open.todo);
              } else setOpen({ ...open, card });
            }}
          />
        ) : null}
      </Dialog>
    </div>
  );
}

/** The one input: written or spoken, then checked by the person before it is saved. */
function Box({ data, onSaved }: { data: DayData; onSaved: () => void }) {
  const t = useTranslations('myDay');
  const locale = useLocale() as Locale;
  const id = useId();
  const toast = useToast();
  const [text, setText] = useState('');
  const [voice, setVoice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<EntryDraft | null>(null);

  async function check(e: FormEvent) {
    e.preventDefault();
    const whole = text.trim();
    if (!whole) return;
    setError(null);
    const task: EntryDraft = {
      kind: 'task',
      text: whole,
      dueAt: null,
      alternatives: [],
      ambiguous: false,
      voice,
    };
    // A long text is kept as it is: a task without a date (RULE-192).
    if (whole.length > 500 || whole.includes('\n')) return setDraft(task);
    setBusy(true);
    const res = await api<Omit<EntryDraft, 'voice'> & { inPast: boolean }>(locale, '/reminders/parse', {
      method: 'POST',
      body: { text: whole, entry: true },
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) setError(res ? (res.problem.detail ?? res.problem.title) : t('failed'));
    else if (res.data.inPast) setError(t('inPast'));
    else setDraft({ ...res.data, voice });
  }

  return (
    <section className={`${CARD} p-4 sm:p-5`} aria-label={t('boxLabel')}>
      {draft ? (
        <div className="animate-card-in" data-testid="day-proposal">
          <SectionTitle>{t('checkTitle')}</SectionTitle>
          <div className="mt-3">
            <EntryForm
              draft={draft}
              timeZone={data.timeZone}
              calendars={data.calendars}
              onCancel={() => setDraft(null)}
              onSaved={() => {
                setDraft(null);
                setText('');
                setVoice(false);
                toast(t('saved'));
                onSaved();
              }}
            />
          </div>
        </div>
      ) : (
        <form {...nonCredentialFormProps} onSubmit={(e) => void check(e)}>
          <label htmlFor={`${id}-box`} className={LABEL}>
            {t('boxLabel')}
          </label>
          <textarea
            {...nonCredentialInputProps}
            id={`${id}-box`}
            rows={2}
            dir="auto"
            maxLength={20_000}
            value={text}
            placeholder={t('boxPlaceholder')}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }}
            className={`mt-1 resize-y ${INPUT}`}
            data-testid="day-box"
          />
          <p className={HINT}>{t('boxHelp')}</p>
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button type="submit" loading={busy}>
              {t('add')}
            </Button>
            <MicButton
              onText={(said) => {
                setText((c) => (c ? `${c} ${said}` : said));
                setVoice(true);
              }}
            />
          </div>
        </form>
      )}
    </section>
  );
}

/** EC-381: what is not in the calendar yet, or still there. */
function Todo({
  items,
  busy,
  onTry,
}: {
  items: CalendarTodo[];
  busy: string | null;
  onTry: (todo: CalendarTodo) => void;
}) {
  const t = useTranslations('myDay');
  if (items.length === 0) return null;
  return (
    <ul className="mt-4 space-y-2" data-testid="day-todo">
      {items.map((todo) => (
        <li
          key={todo.id}
          className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-warn-bg px-4 py-3"
        >
          <Icon name="alert" size={18} className="shrink-0 text-warn" />
          <p className="min-w-0 flex-1 text-sm break-words">
            {t(`todo_${todo.action}`, { title: todo.title, app: t(`app_${todo.provider}`) })}
          </p>
          <Button size="sm" variant="secondary" loading={busy === todo.id} onClick={() => onTry(todo)}>
            {t('tryAgain')}
          </Button>
        </li>
      ))}
    </ul>
  );
}

function List({
  data,
  rows,
  partRows,
  onAll,
}: {
  data: DayData;
  rows: (items: DayEntry[], withDate?: boolean) => ReactNode;
  partRows: Rows;
  onAll: (() => void) | null;
}) {
  const t = useTranslations('myDay');
  const tomorrow = addDays(data.today, 1);
  // An event that began before today stands under Today.
  const first = (e: DayEntry) => (e.date !== null && e.date < data.today ? data.today : e.date);
  const parts = [
    { key: 'late', items: data.late?.items ?? [], withDate: true, more: data.late?.more },
    { key: 'today', items: data.items.filter((e) => first(e) === data.today), withDate: false },
    { key: 'tomorrow', items: data.items.filter((e) => first(e) === tomorrow), withDate: false },
    { key: 'week', items: data.items.filter((e) => (first(e) ?? '') > tomorrow), withDate: true },
    { key: 'later', items: data.later?.items ?? [], withDate: true, more: data.later?.more },
    { key: 'undated', items: data.undated?.items ?? [], withDate: false, more: data.undated?.more },
  ] as const;
  const shown = parts.filter((p) => p.items.length > 0);
  if (shown.length === 0) return <EmptyState icon="calendar">{t('listEmpty')}</EmptyState>;
  return (
    <div className="space-y-6">
      {shown.map((part) => (
        <section key={part.key} aria-labelledby={`part-${part.key}`} data-testid={`day-part-${part.key}`}>
          <h2
            id={`part-${part.key}`}
            className={`flex items-baseline gap-2 text-lg font-semibold ${part.key === 'late' ? 'text-err' : ''}`}
          >
            {t(`part_${part.key}`)}
            <span className="text-sm font-medium text-mute tabular-nums">
              {part.items.length}
              {'more' in part && part.more ? '+' : ''}
            </span>
          </h2>
          <PartPages id={part.key} items={part.items} initial={partRows}>
            {(items) => rows(items, part.withDate)}
          </PartPages>
          {'more' in part && part.more ? (
            onAll ? (
              <Button size="sm" variant="ghost" className="mt-2" onClick={onAll}>
                {t('showAll')}
              </Button>
            ) : (
              <p className={HINT}>{t('tooMany')}</p>
            )
          ) : null}
          {part.key === 'later' && data.calendars.length > 0 ? (
            <p className={HINT}>{t('laterEvents')}</p>
          ) : null}
        </section>
      ))}
    </div>
  );
}

/** RULE-198: a long part of the list in pages; the number of rows is remembered for all parts together. */
function PartPages({
  id,
  items,
  initial,
  children,
}: {
  id: 'late' | 'today' | 'tomorrow' | 'week' | 'later' | 'undated';
  items: DayEntry[];
  initial: Rows;
  children: (items: DayEntry[]) => ReactNode;
}) {
  const t = useTranslations('myDay');
  const [shown, pages] = usePages('my-day', t(`part_${id}`), items, initial, `page-${id}`);
  return (
    <>
      <div className={`${CARD} mt-2 px-3 sm:px-4`}>{children(shown)}</div>
      {pages}
    </>
  );
}

function PeriodTitle({ view, date, from, to }: { view: DayView; date: string; from: string; to: string }) {
  const locale = intlLocaleOf(useLocale() as Locale);
  const at = (d: string) => new Date(`${d}T00:00:00Z`);
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' });
  if (view === 'month') return <bdi>{format({ month: 'long', year: 'numeric' }).format(at(date))}</bdi>;
  if (view === 'day') return <bdi>{format({ dateStyle: 'full' }).format(at(date))}</bdi>;
  return (
    <bdi>{format({ day: 'numeric', month: 'short', year: 'numeric' }).formatRange(at(from), at(to))}</bdi>
  );
}

function LookedAt({ at, timeZone }: { at: string; timeZone: string }) {
  const t = useTranslations('myDay');
  const time = new Intl.DateTimeFormat(intlLocaleOf(useLocale() as Locale), {
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23',
    timeZone,
  });
  return (
    <p className={`${HINT} mt-4`} data-testid="day-looked">
      {t('lookedAt', { time: time.format(new Date(at)) })}
    </p>
  );
}
