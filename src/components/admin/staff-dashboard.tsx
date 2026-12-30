'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type ReactNode } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { api } from '../api-client';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { Card, CARD, SectionTitle } from '../ui/card';
import { CountUp } from '../ui/count-up';
import { Icon } from '../ui/icons';

/** API-233 `PlatformDashboard`: a group is missing without its permission and null when it cannot be read now. */
interface Dashboard {
  generatedAt: string;
  accounts?: {
    users: number;
    newUsersToday: number;
    activePersonal: number;
    activeTeams: number;
    runningTrials: number;
    trialsEndingSoon: number;
    newUsersByDay: DayCount[];
  } | null;
  answers?: {
    today: number;
    last30Days: number;
    topAgents: { catalogueAgentId: string; nameEn: string; nameAr: string; count: number }[];
    otherAgents: number;
  } | null;
  failures?: { failedAnswers24h: number } | null;
  attention: { kind: keyof typeof ATTENTION; count: number }[] | null;
}
interface DayCount {
  day: string;
  count: number;
}

/** Where each entry of "Needs your attention" leads. */
const ATTENTION = {
  accounts_waiting: '/admin/accounts?state=read_only',
  trials_ending: '/admin/accounts?state=active',
  platform_ai_not_working: '/admin/ai-connections',
  drafts_waiting: '/admin/agents',
  no_default_trial_plan: '/admin/plans',
  plans_without_agents: '/admin/plans',
} as const;

/** CR-022 (US-138, FR-155, RULE-141): the whole platform at a glance. Counts only, never content. */
export function StaffDashboard() {
  const t = useTranslations('admin.dashboard');
  const locale = useLocale() as Locale;
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    const res = await api<Dashboard>(
      locale,
      `/admin/dashboard?timeZone=${encodeURIComponent(timeZone)}`,
    ).catch(() => null);
    if (res?.ok) setData(res.data);
    setError(res?.ok ? null : (res?.problem.title ?? t('failed')));
    setLoading(false);
  }, [locale, t]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const refresh = () => {
    setLoading(true);
    void load();
  };
  if (!data) {
    return error ? (
      <div className="max-w-xl">
        <FormMessage kind="error">{error}</FormMessage>
        <Button variant="secondary" className="mt-4" loading={loading} onClick={refresh}>
          {t('refresh')}
        </Button>
      </div>
    ) : (
      <p role="status" className="text-mute">
        {t('loading')}
      </p>
    );
  }
  const { accounts, answers, failures, attention } = data;
  const time = new Intl.DateTimeFormat(intlLocaleOf(locale), { timeStyle: 'short' });
  return (
    <div className="space-y-4" data-testid="staff-dashboard" aria-busy={loading}>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {accounts === undefined ? null : (
          <>
            <Stat
              label={t('users')}
              value={accounts?.users}
              note={accounts && t('newToday', { count: accounts.newUsersToday })}
              testId="stat-users"
            />
            <Stat
              label={t('activeAccounts')}
              value={accounts && accounts.activePersonal + accounts.activeTeams}
              note={
                accounts &&
                t('personalAndTeams', { personal: accounts.activePersonal, teams: accounts.activeTeams })
              }
              testId="stat-accounts"
            />
            <Stat
              label={t('runningTrials')}
              value={accounts?.runningTrials}
              note={accounts && t('endingSoon', { count: accounts.trialsEndingSoon })}
              testId="stat-trials"
            />
          </>
        )}
        {answers === undefined ? null : (
          <Stat
            label={t('answersToday')}
            value={answers?.today}
            note={answers && t('answers30Days', { count: answers.last30Days })}
            testId="stat-answers"
          />
        )}
        {failures === undefined ? null : (
          <Stat
            label={t('failedAnswers')}
            value={failures?.failedAnswers24h}
            note={failures && t('last24Hours')}
            testId="stat-failures"
          />
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {accounts === undefined ? null : (
          <Section title={t('newUsersByDay')} testId="new-users-chart">
            {accounts ? <DayBars days={accounts.newUsersByDay} /> : <NotAvailable />}
          </Section>
        )}
        {answers === undefined ? null : (
          <Section title={t('topAgents')} testId="top-agents">
            {answers ? <TopAgents answers={answers} /> : <NotAvailable />}
          </Section>
        )}
        {accounts === undefined ? null : (
          <Section title={t('attention')} testId="attention">
            {attention === null ? (
              <NotAvailable />
            ) : attention.length === 0 ? (
              <p className="flex items-center gap-2 text-mute">
                <Icon name="check" size={18} className="shrink-0 text-ok" />
                {t('nothing')}
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {attention.map(({ kind, count }) => (
                  <li key={kind}>
                    <Link
                      href={ATTENTION[kind]}
                      prefetch={false}
                      className="flex min-h-11 items-center gap-2 py-2 font-medium text-ink hover:text-accent"
                    >
                      <Icon name="alert" size={18} className="shrink-0 text-warn" />
                      <span className="min-w-0 flex-1">{t(`attention_${kind}`, { count })}</span>
                      <Icon name="chevron" size={16} className="shrink-0 text-mute rtl:rotate-180" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        )}
      </div>
      {accounts === undefined && answers === undefined && failures === undefined ? (
        <p className="text-mute">{t('noNumbers')}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3 text-sm text-mute">
          <span>{t('updated', { time: time.format(new Date(data.generatedAt)) })}</span>
          <Button variant="secondary" size="sm" loading={loading} onClick={refresh}>
            {t('refresh')}
          </Button>
        </div>
      )}
    </div>
  );
}

const useNumber = () => {
  const locale = useLocale() as Locale;
  const format = new Intl.NumberFormat(intlLocaleOf(locale), { maximumFractionDigits: 0 });
  return (value: number) => format.format(value);
};

/** EC-265: a number that cannot be read is never shown as 0. */
function NotAvailable() {
  const t = useTranslations('admin.dashboard');
  return <p className="text-mute">{t('notAvailable')}</p>;
}

function Stat({
  label,
  value,
  note,
  testId,
}: {
  label: string;
  value: number | null | undefined;
  note: string | null | undefined;
  testId: string;
}) {
  const number = useNumber();
  return (
    <div className={`${CARD} px-5 py-4`} data-testid={testId}>
      <p className="text-sm font-medium text-mute">{label}</p>
      {typeof value === 'number' ? (
        <>
          <p className="mt-1 font-display text-3xl leading-10 font-bold text-ink">
            <CountUp value={value} format={number} />
          </p>
          <p className="text-sm text-mute">{note}</p>
        </>
      ) : (
        <div className="mt-2">
          <NotAvailable />
        </div>
      )}
    </div>
  );
}

function Section({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <Card as="section" data-testid={testId}>
      <SectionTitle>{title}</SectionTitle>
      <div className="mt-4">{children}</div>
    </Card>
  );
}

/** One bar per day with its number, in reading direction; every day is also readable as text. */
function DayBars({ days }: { days: DayCount[] }) {
  const t = useTranslations('admin.dashboard');
  const locale = useLocale() as Locale;
  const number = useNumber();
  const intl = intlLocaleOf(locale);
  const full = new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const short = new Intl.DateTimeFormat(intl, { day: 'numeric', timeZone: 'UTC' });
  const max = Math.max(1, ...days.map((d) => d.count));
  return (
    <ol className="flex h-44 gap-1 sm:gap-1.5">
      {days.map(({ day, count }) => {
        const date = new Date(`${day}T00:00:00Z`);
        return (
          <li
            key={day}
            className="flex h-full min-w-0 flex-1 flex-col text-center text-xs text-mute tabular-nums"
          >
            <span className="sr-only">{t('dayUsers', { day: full.format(date), count })}</span>
            <span aria-hidden="true" className="flex min-h-0 flex-1 flex-col items-center justify-end">
              <span className={count > 0 ? 'mb-1 text-ink' : 'mb-1'}>{number(count)}</span>
              <span
                className="w-full max-w-6 shrink-0 origin-bottom animate-bar-grow rounded-t bg-accent"
                style={{ height: count > 0 ? `${(count / max) * 80}%` : '1px' }}
              />
            </span>
            <span aria-hidden="true" className="border-t border-line pt-1">
              {short.format(date)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function TopAgents({ answers }: { answers: NonNullable<Dashboard['answers']> }) {
  const t = useTranslations('admin.dashboard');
  const locale = useLocale();
  const number = useNumber();
  const { topAgents, otherAgents, last30Days } = answers;
  if (last30Days === 0) return <p className="text-mute">{t('noAnswers')}</p>;
  const rows = [
    ...topAgents.map((a) => ({
      key: a.catalogueAgentId,
      name: locale === 'ar' ? a.nameAr : a.nameEn,
      count: a.count,
      bar: 'bg-accent',
    })),
    ...(otherAgents > 0
      ? [{ key: 'other', name: t('otherAgents'), count: otherAgents, bar: 'bg-mute' }]
      : []),
  ];
  const max = Math.max(...rows.map((r) => r.count));
  return (
    <ul className="space-y-3">
      {rows.map(({ key, name, count, bar }) => (
        <li key={key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm">
          <span className="truncate font-medium">{name}</span>
          <span className="font-semibold tabular-nums">{number(count)}</span>
          <span aria-hidden="true" className="col-span-2 h-2 overflow-hidden rounded-full bg-surface-2">
            <span
              className={`block h-full origin-left animate-line-grow rounded-full rtl:origin-right ${bar}`}
              style={{ width: `${(count / max) * 100}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
