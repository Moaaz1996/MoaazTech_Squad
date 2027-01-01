'use client';

import { useLocale, useTranslations } from 'next-intl';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { daysOf, onDay, type DayData, type DayEntry } from '@/lib/my-day';

import { CARD } from './ui/card';

/** What fits into a day of the month; the others are behind "+12" (EC-380). */
const IN_MONTH = 3;
const IN_WEEK = 8;

const tone = (e: DayEntry) =>
  e.late
    ? 'bg-err-bg text-err'
    : e.kind === 'event'
      ? 'bg-info-bg text-info'
      : 'bg-accent-soft text-accent-ink';
const dot = (e: DayEntry) => (e.late ? 'bg-err' : e.kind === 'event' ? 'bg-info' : 'bg-accent');

/** RULE-189: a week or a month; every day leads to its own list. On a phone a day of the month has dots only. */
export function DayGrid({
  data,
  month,
  hrefOf,
}: {
  data: DayData;
  /** `YYYY-MM` of the month that is shown; null for a week. */
  month: string | null;
  hrefOf: (date: string) => string;
}) {
  const t = useTranslations('myDay');
  const locale = useLocale() as Locale;
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(intlLocaleOf(locale), { ...options, timeZone: 'UTC' });
  const at = (date: string) => new Date(`${date}T00:00:00Z`);
  const weekday = format({ weekday: 'short' });
  const whole = format({ dateStyle: 'full' });
  const number = format({ day: 'numeric' });
  const time = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    timeStyle: 'short',
    hourCycle: 'h23',
    timeZone: data.timeZone,
  });
  const days = daysOf(data.from, data.to);
  const max = month ? IN_MONTH : IN_WEEK;
  return (
    <div className={`${CARD} overflow-hidden`}>
      <div
        aria-hidden="true"
        className={`grid-cols-7 border-b border-line ${month ? 'grid' : 'hidden sm:grid'}`}
      >
        {days.slice(0, 7).map((date) => (
          <span key={date} className="px-1 py-2 text-center text-xs font-semibold text-mute">
            {weekday.format(at(date))}
          </span>
        ))}
      </div>
      <ol
        className={`grid gap-px bg-line ${month ? 'grid-cols-7' : 'grid-cols-1 sm:grid-cols-7'}`}
        data-testid={month ? 'day-month' : 'day-week'}
      >
        {days.map((date) => {
          const items = data.items.filter((e) => onDay(e, date));
          const other = month !== null && date.slice(0, 7) !== month;
          const isToday = date === data.today;
          const more = items.length - max;
          return (
            <li
              key={date}
              data-date={date}
              className={`min-w-0 ${other ? 'bg-surface-2' : 'bg-surface'} ${month ? 'min-h-16 sm:min-h-28' : 'sm:min-h-60'}`}
            >
              <Link
                href={hrefOf(date)}
                aria-current={isToday ? 'date' : undefined}
                className="relative flex h-full flex-col gap-1 p-1.5 transition-colors hover:bg-accent-soft focus-visible:-outline-offset-3"
              >
                <span className="sr-only">
                  {t('dayName', { day: whole.format(at(date)), count: items.length })}{' '}
                </span>
                <span aria-hidden="true" className="flex items-center gap-2 text-sm">
                  <span
                    className={`grid size-7 place-items-center rounded-full tabular-nums ${
                      isToday
                        ? 'bg-brand-gradient-strong font-bold text-on-brand'
                        : other
                          ? 'text-mute'
                          : 'font-semibold'
                    }`}
                  >
                    {number.format(at(date))}
                  </span>
                  {month ? null : <span className="text-mute sm:hidden">{weekday.format(at(date))}</span>}
                </span>
                {month && items.length > 0 ? (
                  <span aria-hidden="true" className="flex flex-wrap items-center gap-1 px-1 sm:hidden">
                    {items.slice(0, IN_MONTH).map((e) => (
                      <span key={e.kind + e.id} className={`size-1.5 rounded-full ${dot(e)}`} />
                    ))}
                    {more > 0 ? <span className="text-[11px] text-mute">+{more}</span> : null}
                  </span>
                ) : null}
                <span className={`min-w-0 flex-col gap-1 ${month ? 'hidden sm:flex' : 'flex'}`}>
                  {items.slice(0, max).map((e) => (
                    <span
                      key={e.kind + e.id}
                      className={`truncate rounded-[6px] px-1.5 py-0.5 text-xs font-medium ${tone(e)} ${e.done ? 'line-through opacity-70' : ''}`}
                    >
                      {e.at && !e.allDay && e.date === date ? (
                        <bdi className="tabular-nums">{time.format(new Date(e.at))} </bdi>
                      ) : null}
                      <bdi>{e.title}</bdi>
                    </span>
                  ))}
                  {more > 0 ? (
                    <span className="px-1.5 text-xs font-semibold text-accent">+{more}</span>
                  ) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
