import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { AgentLabels, type AgentColourMap } from '@/components/agent-labels';
import {
  HomeAgents,
  HomeChart,
  HomePart,
  HomeToday,
  HomeWaitingList,
  HomeWeek,
} from '@/components/home-facts';
import { HomeSquad } from '@/components/home-squad';
import { LimitCards } from '@/components/plan-settings';
import { buttonClasses } from '@/components/ui/button';
import { CARD, SectionTitle } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { Icon, type IconName } from '@/components/ui/icons';
import { toLocale, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { logger } from '@/lib/logger';
import { formatDateTime, hourIn } from '@/lib/time/zones';
import type { SessionUser } from '@/modules/auth';

/**
 * CR-034 (US-170, FR-191): greeting, a new conversation, the squad and the last conversations. CR-042 (US-181, FR-202, RULE-185): the
 * day, what waits, the numbers of the week, a chart, the busiest agents and the plan, from the person's own data. Each part loads on
 * its own, so that a slow or failed one (a connected calendar) does not hold the others (EC-374).
 */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const c = container();
  const isAdmin = user.role !== 'member';
  const [t, all, recent, settings, name, connections] = await Promise.all([
    getTranslations('home'),
    c.agents.list(user.accountId, { own: true }),
    c.chat.listThreads(user.accountId, { status: 'active', limit: 3 }, locale),
    c.settings.get(user.accountId),
    c.auth.displayName(user.userId),
    isAdmin ? c.ai.list(user.accountId) : null,
  ]);
  const agents = all
    .filter((a) => a.enabled && a.availableToMe)
    .map((a) => ({
      id: a.id,
      slug: a.isBuiltin ? a.slug : null,
      colour: a.colour,
      name: locale === 'ar' ? a.nameAr : a.nameEn,
      role: locale === 'ar' ? a.roleAr : a.roleEn,
    }));
  const hour = hourIn(c.clock.now(), settings.timeZone);
  const greeting = t(hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening');
  const threads = recent.items.slice(0, 3);
  const colours = Object.fromEntries(
    all.map((a) => [a.id, { slug: a.isBuiltin ? a.slug : null, colour: a.colour }]),
  );
  const names = new Map(all.map((a) => [a.id, locale === 'ar' ? a.nameAr : a.nameEn]));
  const coordinator = all.some((a) => a.slug === 'coordinator' && a.isBuiltin && a.availableToMe);
  const shared = { user, locale, coordinator };
  return (
    <>
      <HomeSquad greeting={name ? t('named', { greeting, name }) : greeting} agents={agents} />
      {connections && !connections.some((x) => x.purpose === 'chat') ? (
        <Step
          icon="ai"
          title={t('connectTitle')}
          body={t('connectBody')}
          href="/settings/ai#guide"
          action={t('connect')}
        />
      ) : null}
      {isAdmin && agents.length === 0 ? (
        <Step
          icon="agents"
          title={t('chooseTitle')}
          body={t('chooseBody')}
          href="/agents"
          action={t('choose')}
        />
      ) : null}
      <div className="mt-10 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {coordinator ? (
          <HomePart id="home-today" title={t('today')} link={{ href: '/coordinator', label: t('todayOpen') }}>
            <Suspense fallback={<Loading />}>
              <Today {...shared} />
            </Suspense>
          </HomePart>
        ) : null}
        <HomePart id="home-waiting" title={t('waiting')} className={coordinator ? '' : 'lg:col-span-2'}>
          <Suspense fallback={<Loading />}>
            <Waiting {...shared} />
          </Suspense>
        </HomePart>
      </div>
      {threads.length > 0 ? (
        <Suspense fallback={<Loading />}>
          <Numbers {...shared} zone={settings.timeZone} names={names} colours={colours} />
        </Suspense>
      ) : null}
      <section aria-labelledby="home-recent" className="mt-10">
        <div className="flex items-center justify-between gap-3">
          <SectionTitle id="home-recent">{t('recent')}</SectionTitle>
          <Link href="/chat" className={LINK}>
            {t('all')}
          </Link>
        </div>
        {threads.length === 0 ? (
          <p className="mt-3 text-mute">{t('recentNone')}</p>
        ) : (
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="home-recent">
            {threads.map((thread) => {
              return (
                <li key={thread.id}>
                  <Link
                    href={`/chat/${thread.id}`}
                    className={`${CARD} flex h-full flex-col gap-3 p-4 transition-[translate] duration-300 ease-smooth hover:-translate-y-1`}
                  >
                    <span className="line-clamp-2 font-semibold break-words" dir="auto">
                      {thread.title || t('untitled')}
                    </span>
                    <span className="mt-auto flex flex-wrap items-center justify-between gap-2 text-sm text-mute">
                      <AgentLabels agents={thread.agents ?? []} colours={colours} />
                      <time dateTime={thread.lastMessageAt ?? thread.createdAt}>
                        {formatDateTime(
                          new Date(thread.lastMessageAt ?? thread.createdAt),
                          locale,
                          settings.timeZone,
                        )}
                      </time>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {isAdmin ? (
        <Suspense fallback={null}>
          <Plan {...shared} />
        </Suspense>
      ) : null}
    </>
  );
}

interface PartProps {
  user: SessionUser;
  locale: Locale;
  coordinator: boolean;
}

const Loading = () => (
  <div aria-hidden="true" className="mt-4 h-24 animate-pulse rounded-control bg-surface-2" />
);

/** EC-374: a part that cannot be read says so; the others are shown. */
async function read<T>(part: string, work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (error) {
    logger.warn({ event: 'home.part_failed', part, error: error instanceof Error ? error.name : 'unknown' });
    return null;
  }
}

async function Today({ user }: PartProps) {
  const agenda = await read('today', container().coordinator.today(user.accountId));
  if (agenda) return <HomeToday agenda={agenda} />;
  return <p className="mt-3 text-mute">{(await getTranslations('home'))('todayFailed')}</p>;
}

async function Waiting({ user, coordinator }: PartProps) {
  const t = await getTranslations('home');
  const waiting = await read('waiting', container().home.waiting(user.accountId));
  if (!waiting) return <p className="mt-3 text-mute">{t('waitingFailed')}</p>;
  return (
    <HomeWaitingList
      items={[
        ...(coordinator && waiting.lateTasks > 0
          ? [
              {
                icon: 'alert' as const,
                text: t('lateTasks', { count: waiting.lateTasks }),
                href: '/coordinator/tasks',
                late: true,
              },
            ]
          : []),
        ...(waiting.suggestions > 0
          ? [
              {
                icon: 'knowledge' as const,
                text: t('suggestions', { count: waiting.suggestions }),
                href: '/knowledge/suggestions',
              },
            ]
          : []),
        ...waiting.minutes.map((m) => ({
          icon: 'meetings' as const,
          text: t('minutesReady', { title: m.title || t('meeting') }),
          href: `/meetings/${m.meetingId}`,
        })),
      ]}
    />
  );
}

async function Numbers({
  user,
  coordinator,
  zone,
  names,
  colours,
}: PartProps & { zone: string; names: Map<string, string>; colours: AgentColourMap }) {
  const t = await getTranslations('home');
  const numbers = await read('numbers', container().home.numbers(user.accountId, zone));
  if (!numbers) return <p className="mt-8 text-mute">{t('waitingFailed')}</p>;
  const { week, days } = numbers;
  const agents = numbers.agents.flatMap(({ agentId, answers }) => {
    const name = names.get(agentId);
    return name ? [{ id: agentId, name, answers, ...colours[agentId] }] : [];
  });
  return (
    <>
      <HomeWeek
        items={[
          { key: 'conversations', icon: 'chat', ...week.conversations },
          { key: 'answers', icon: 'agents', ...week.answers },
          ...(coordinator ? [{ key: 'tasks' as const, icon: 'check' as const, ...week.tasks }] : []),
          { key: 'meetings', icon: 'meetings', ...week.meetings },
        ]}
      />
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <HomePart
          id="home-answers"
          title={t('chart')}
          className={agents.length > 0 ? 'lg:col-span-2' : 'lg:col-span-3'}
        >
          <HomeChart days={days} />
        </HomePart>
        {agents.length > 0 ? (
          <HomePart id="home-busiest" title={t('busiest')}>
            <HomeAgents agents={agents} />
          </HomePart>
        ) : null}
      </div>
    </>
  );
}

async function Plan({ user, locale }: PartProps) {
  const t = await getTranslations('home');
  const c = container();
  const plan = await read('plan', Promise.all([c.accounts.get(user, locale), c.usageStats.searches()]));
  if (!plan) return null;
  const [{ limits, usage }, searches] = plan;
  return (
    <section aria-labelledby="home-plan" className="mt-10" data-testid="home-plan">
      <div className="flex items-center justify-between gap-3">
        <SectionTitle id="home-plan">{t('plan')}</SectionTitle>
        <Link href="/settings/plan" className={LINK}>
          {t('planOpen')}
        </Link>
      </div>
      <LimitCards
        columns="sm:grid-cols-3"
        extraSearches={searches.addOnSearchesRemaining}
        items={[
          { key: 'searches', used: searches.platformUsed, limit: searches.platformLimit },
          { key: 'tasks', used: usage.activeTasks, limit: limits.activeTasks },
          { key: 'storage', used: usage.storageBytes, limit: limits.storageBytes },
        ]}
      />
    </section>
  );
}

function Step({
  icon,
  title,
  body,
  href,
  action,
}: {
  icon: IconName;
  title: string;
  body: string;
  href: string;
  action: string;
}) {
  return (
    <section className={`${CARD} mt-8 flex flex-wrap items-center gap-4 p-4 sm:p-5`}>
      <span className="grid size-11 shrink-0 place-items-center rounded-control bg-accent-soft text-accent-ink">
        <Icon name={icon} />
      </span>
      <div className="min-w-48 flex-1">
        <h2 className="font-semibold">{title}</h2>
        <p className="text-sm text-mute">{body}</p>
      </div>
      <Link href={href} className={buttonClasses('primary', 'sm')}>
        {action}
      </Link>
    </section>
  );
}
