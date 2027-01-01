'use client';

import { useLocale, useTranslations } from 'next-intl';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import type { DayEntry } from '@/lib/my-day';

import { useAppPath, useInWorkspace } from './use-app-path';
import { Button } from './ui/button';
import { chipClasses } from './ui/chip';
import { LINK } from './ui/field';
import { Icon } from './ui/icons';

export type Snooze = '10m' | '1h' | 'tomorrow_0900';
export interface RowActions {
  toggle: (entry: DayEntry) => void;
  edit: (entry: DayEntry) => void;
  remove: (entry: DayEntry) => void;
  snooze: (entry: DayEntry, by: Snooze) => void;
  /** The entry that is being saved. */
  busy: string | null;
}

const ICON_BUTTON =
  'press grid size-10 shrink-0 place-items-center rounded-control text-mute transition-colors hover:bg-accent-soft hover:text-accent-ink disabled:opacity-60';

export function EntryRows({
  items,
  timeZone,
  withDate = false,
  actions,
}: {
  items: DayEntry[];
  timeZone: string;
  /** In the parts that hold more than one day. */
  withDate?: boolean;
  actions: RowActions;
}) {
  return (
    <ul className="divide-y divide-line">
      {items.map((entry) => (
        <Row
          key={`${entry.kind}:${entry.id}`}
          entry={entry}
          timeZone={timeZone}
          withDate={withDate}
          actions={actions}
        />
      ))}
    </ul>
  );
}

function Row({
  entry,
  timeZone,
  withDate,
  actions,
}: {
  entry: DayEntry;
  timeZone: string;
  withDate: boolean;
  actions: RowActions;
}) {
  const t = useTranslations('myDay');
  const locale = useLocale() as Locale;
  const { event } = entry;
  const busy = actions.busy === entry.id;
  const intl = intlLocaleOf(locale);
  const time = new Intl.DateTimeFormat(intl, { timeStyle: 'short', hourCycle: 'h23', timeZone });
  const day = new Intl.DateTimeFormat(intl, { weekday: 'short', day: 'numeric', month: 'short', timeZone });
  const at = entry.at ? new Date(entry.at) : null;
  const canChange = !event || event.canChange;
  return (
    <li
      className="flex items-start gap-2 py-3 sm:gap-3"
      data-testid="day-entry"
      data-kind={entry.kind}
      data-done={entry.done || undefined}
    >
      {event ? (
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center text-accent">
          <Icon name="calendar" size={20} />
        </span>
      ) : (
        <button
          type="button"
          role="checkbox"
          aria-checked={entry.done}
          aria-label={t('doneName', { title: entry.title })}
          disabled={busy}
          onClick={() => actions.toggle(entry)}
          className="press grid size-10 shrink-0 place-items-center rounded-control disabled:opacity-60"
        >
          <span
            aria-hidden="true"
            className={`grid size-6 place-items-center rounded-full border-2 transition-colors ${
              entry.done ? 'border-accent bg-brand-gradient-strong text-on-brand' : 'border-mute'
            }`}
          >
            {entry.done ? <Icon name="check" size={14} /> : null}
          </span>
        </button>
      )}
      <div className="min-w-0 flex-1 pt-2">
        <p dir="auto" className={`font-medium break-words ${entry.done ? 'text-mute line-through' : ''}`}>
          {entry.title}
        </p>
        {entry.details ? (
          <p dir="auto" className="mt-0.5 line-clamp-2 text-sm break-words whitespace-pre-line text-mute">
            {entry.details}
          </p>
        ) : null}
        <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm text-mute">
          {at ? (
            <span className={`font-semibold tabular-nums ${entry.late ? 'text-err' : 'text-accent-ink'}`}>
              {withDate ? <bdi>{day.format(at)} </bdi> : null}
              {entry.allDay ? (
                t('allDay')
              ) : (
                <bdi>
                  {time.format(at)}
                  {event?.endAt ? `–${time.format(new Date(event.endAt))}` : ''}
                </bdi>
              )}
            </span>
          ) : null}
          <span>{t(`kind_${entry.kind}`)}</span>
          {entry.late ? <span className={chipClasses('err')}>{t('late')}</span> : null}
          {entry.reminder?.snoozed ? <span>{t('snoozed')}</span> : null}
          {entry.priority === 'high' ? (
            <span className={chipClasses('warn')}>{t('priority_high')}</span>
          ) : null}
          {entry.assignee ? <span dir="auto">{t('assigneeShort', { name: entry.assignee })}</span> : null}
          <Source entry={entry} />
        </p>
        {entry.reminder?.status === 'delivered' && entry.late ? (
          <div
            className="mt-2 flex flex-wrap gap-2"
            role="group"
            aria-label={t('snoozeName', { title: entry.title })}
          >
            {(['10m', '1h', 'tomorrow_0900'] as const).map((by) => (
              <Button
                key={by}
                size="xs"
                variant="secondary"
                disabled={busy}
                onClick={() => actions.snooze(entry, by)}
              >
                {t(`snooze_${by}`)}
              </Button>
            ))}
          </div>
        ) : null}
      </div>
      {canChange ? (
        <div className="flex shrink-0">
          <button
            type="button"
            className={ICON_BUTTON}
            aria-label={t('editName', { title: entry.title })}
            title={t('edit')}
            disabled={busy}
            onClick={() => actions.edit(entry)}
          >
            <Icon name="edit" size={18} />
          </button>
          <button
            type="button"
            className={ICON_BUTTON}
            aria-label={t('deleteName', { title: entry.title })}
            title={t('delete')}
            disabled={busy}
            onClick={() => actions.remove(entry)}
          >
            <Icon name="trash" size={18} />
          </button>
        </div>
      ) : null}
    </li>
  );
}

/** RULE-189: where an entry came from, with a link while that still exists. */
function Source({ entry }: { entry: DayEntry }) {
  const t = useTranslations('myDay');
  const path = useAppPath();
  // The workspace has no meetings (CR-028).
  const inWorkspace = useInWorkspace();
  const { event, calendar, origin } = entry;
  const link = origin?.threadId
    ? { href: path(`/chat/${origin.threadId}`), label: t('from_chat') }
    : origin?.meetingId && !inWorkspace
      ? { href: `/meetings/${origin.meetingId}`, label: t('from_meeting') }
      : null;
  return (
    <>
      {event ? (
        <span>
          {t(`app_${event.provider}`)} · <bdi dir="ltr">{event.address}</bdi>
        </span>
      ) : null}
      {calendar ? (
        <span className={chipClasses(calendar.state === 'ok' ? 'info' : 'warn')}>
          <Icon name="calendar" size={12} />
          {t(calendar.state === 'ok' ? 'inCalendar' : 'notInCalendar', {
            app: t(`app_${calendar.provider}`),
          })}
        </span>
      ) : null}
      {link ? (
        <Link href={link.href} className={LINK}>
          {link.label}
        </Link>
      ) : origin && origin.via !== 'web' ? (
        <span>{t(`from_${origin.via}`)}</span>
      ) : null}
    </>
  );
}
