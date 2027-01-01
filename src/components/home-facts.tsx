import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { CSSProperties, ReactNode } from 'react';

import { Link } from '@/lib/i18n/navigation';
import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import type { AgendaView } from './coordinator-types';
import { agentColour } from './ui/agent-colour';
import { AgentAvatar, type AgentIdentity } from './ui/agent-avatar';
import { CARD, SectionTitle } from './ui/card';
import { chipClasses } from './ui/chip';
import { LINK } from './ui/field';
import { HomeNumber } from './home-number';
import { Icon, type IconName } from './ui/icons';

/** CR-042 (US-181, RULE-185): a part of Home with its title and a link to the page that has all of it. */
export function HomePart({
  id,
  title,
  link,
  className = '',
  children,
}: {
  id: string;
  title: string;
  link?: { href: string; label: string };
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      data-testid={id}
      className={`${CARD} flex min-w-0 flex-col p-4 sm:p-5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <SectionTitle id={id}>{title}</SectionTitle>
        {link ? (
          <Link href={link.href} className={`text-sm ${LINK}`}>
            {link.label}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

const MAX_TODAY = 5;

/** Reminders, tasks and connected events of today, by time. Late tasks stand under "Waiting for you". */
export function HomeToday({ agenda }: { agenda: AgendaView }) {
  const t = useTranslations('home');
  const tc = useTranslations('coordinator');
  const time = new Intl.DateTimeFormat(intlLocaleOf(useLocale() as Locale), {
    timeStyle: 'short',
    timeZone: agenda.timeZone,
  });
  const items = agenda.items.filter((x) => !x.overdue);
  return (
    <>
      {items.length === 0 ? <p className="mt-3 text-mute">{t('todayNone')}</p> : null}
      <ul className="mt-3 divide-y divide-line empty:hidden">
        {items.slice(0, MAX_TODAY).map((item) => (
          <li key={`${item.kind}-${item.id}`} className="flex items-center gap-3 py-2.5">
            <bdi className="w-20 shrink-0 text-sm font-semibold text-accent-ink tabular-nums">
              {item.allDay ? t('allDay') : item.at ? time.format(new Date(item.at)) : t('noTime')}
            </bdi>
            <bdi className="min-w-0 flex-1 truncate font-medium">{item.title}</bdi>
            <span className={chipClasses(item.kind === 'task' ? 'accent' : 'info')}>
              {tc(`kind_${item.kind}`)}
            </span>
          </li>
        ))}
      </ul>
      {items.length > MAX_TODAY ? (
        <p className="mt-2 text-sm text-mute">{t('more', { count: items.length - MAX_TODAY })}</p>
      ) : null}
      {agenda.calendarFailed ? <p className="mt-2 text-sm text-warn">{t('calendarFailed')}</p> : null}
    </>
  );
}

export function HomeWaitingList({
  items,
}: {
  items: { icon: IconName; text: string; href: string; late?: boolean }[];
}) {
  const t = useTranslations('home');
  if (items.length === 0)
    return (
      <p className="mt-3 flex items-center gap-2 text-mute">
        <Icon name="check" size={18} className="text-ok" />
        {t('waitingNone')}
      </p>
    );
  return (
    <ul className="mt-3 space-y-2">
      {items.map((item) => (
        <li key={item.href + item.text}>
          <Link
            href={item.href}
            className="flex min-h-11 items-center gap-3 rounded-control bg-surface-2 px-3 py-2 font-medium transition-colors hover:bg-accent-soft"
          >
            <Icon
              name={item.icon}
              size={18}
              className={`shrink-0 ${item.late ? 'text-err' : 'text-accent'}`}
            />
            <span className="min-w-0 flex-1 break-words" dir="auto">
              {item.text}
            </span>
            <Icon name="chevron" size={16} className="shrink-0 text-mute rtl:-scale-x-100" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Numbers of the last 7 days. An empty week before gives no comparison (EC-373). */
export function HomeWeek({
  items,
}: {
  items: {
    key: 'conversations' | 'answers' | 'tasks' | 'meetings';
    icon: IconName;
    now: number;
    before: number;
  }[];
}) {
  const t = useTranslations('home');
  const format = useFormatter();
  const compared = (now: number, before: number) =>
    before === 0
      ? null
      : now === before
        ? t('same')
        : t(now > before ? 'moreThan' : 'fewerThan', { count: format.number(Math.abs(now - before)) });
  return (
    <section aria-labelledby="home-week" className="mt-8" data-testid="home-week">
      <SectionTitle id="home-week">{t('week')}</SectionTitle>
      <p className="mt-1 text-sm text-mute">{t('weekNote')}</p>
      <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {items.map((item) => (
          <div
            key={item.key}
            className={`${CARD} flex min-w-0 flex-col gap-1 p-4`}
            data-testid={`home-stat-${item.key}`}
          >
            <dt className="flex items-center gap-2 text-sm font-medium text-mute">
              <Icon name={item.icon} size={18} className="shrink-0 text-accent" />
              {t(`stat_${item.key}`)}
            </dt>
            <dd className="font-display text-3xl font-bold tabular-nums">
              <HomeNumber value={item.now} />
            </dd>
            <dd className="text-xs text-mute">{compared(item.now, item.before)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** One bar for each day; pointing at a bar shows its number, and the list reads as text. */
export function HomeChart({ days }: { days: { date: string; answers: number }[] }) {
  const t = useTranslations('home');
  const format = useFormatter();
  const day = (date: string, short = false) =>
    format.dateTime(new Date(`${date}T00:00:00Z`), {
      day: 'numeric',
      ...(short ? {} : { weekday: 'short', month: 'short' }),
      timeZone: 'UTC',
    });
  const total = days.reduce((sum, d) => sum + d.answers, 0);
  const top = days.reduce((best, d) => (d.answers > best.answers ? d : best), { date: '', answers: 0 });
  if (total === 0) return <p className="mt-3 text-mute">{t('chartNone')}</p>;
  return (
    <>
      <p className="mt-1 text-sm text-mute">
        {t('chartSummary', { total, day: day(top.date), highest: format.number(top.answers) })}
      </p>
      <ol className="mt-4 flex h-44 items-stretch gap-1 sm:gap-2" data-testid="home-chart">
        {days.map((d) => {
          const text = t('chartDay', { day: day(d.date), count: d.answers });
          return (
            <li key={d.date} className="group relative flex min-w-0 flex-1 flex-col" data-value={d.answers}>
              <span className="sr-only">{text}</span>
              <span aria-hidden="true" className="flex flex-1 items-end justify-center border-b border-line">
                <span
                  className={`w-full max-w-7 rounded-t-[4px] ${d.answers > 0 ? 'animate-bar-grow bg-accent [transform-origin:bottom] group-hover:opacity-75' : 'h-px bg-mute'}`}
                  style={
                    d.answers > 0 ? { height: `${Math.max(3, (d.answers / top.answers) * 100)}%` } : undefined
                  }
                />
              </span>
              <span aria-hidden="true" className="mt-1.5 text-center text-[11px] text-mute tabular-nums">
                {day(d.date, true)}
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-1/2 bottom-full z-10 hidden w-max -translate-x-1/2 rounded-chip border border-line bg-surface px-2.5 py-1.5 text-xs font-medium shadow-pop group-hover:block rtl:translate-x-1/2"
              >
                {text}
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

export function HomeAgents({ agents }: { agents: (AgentIdentity & { id: string; answers: number })[] }) {
  const t = useTranslations('home');
  const most = Math.max(1, ...agents.map((a) => a.answers));
  return (
    <>
      <p className="mt-1 text-sm text-mute">{t('busiestNote')}</p>
      <ul className="mt-4 space-y-3">
        {agents.map((agent) => (
          <li key={agent.id} className="flex items-center gap-3">
            <AgentAvatar agent={agent} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <bdi className="truncate font-medium">{agent.name}</bdi>
                <span className="shrink-0 text-sm text-mute tabular-nums">
                  {t('answers', { count: agent.answers })}
                </span>
              </span>
              <span aria-hidden="true" className="mt-1 block h-2 overflow-hidden rounded-full bg-surface-2">
                <span
                  className="block h-full rounded-full"
                  style={
                    {
                      width: `${(agent.answers / most) * 100}%`,
                      backgroundColor: agentColour(agent).cssVar,
                    } as CSSProperties
                  }
                />
              </span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
