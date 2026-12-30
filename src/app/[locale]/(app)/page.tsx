import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { HomeSquad } from '@/components/home-squad';
import { AgentAvatar } from '@/components/ui/agent-avatar';
import { buttonClasses } from '@/components/ui/button';
import { CARD, SectionTitle } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { Icon, type IconName } from '@/components/ui/icons';
import { toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { formatDateTime, hourIn } from '@/lib/time/zones';

/** CR-034 (US-170, FR-191): greeting, a new conversation, the squad and the last conversations. */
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
  const byId = new Map(agents.map((a) => [a.id, a]));
  const hour = hourIn(c.clock.now(), settings.timeZone);
  const greeting = t(hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening');
  const threads = recent.items.slice(0, 3);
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
              const last = (thread.lastAddressees ?? []).slice(0, 4);
              return (
                <li key={thread.id}>
                  <Link
                    href={`/chat/${thread.id}`}
                    className={`${CARD} flex h-full flex-col gap-3 p-4 transition-[translate] duration-300 ease-smooth hover:-translate-y-1`}
                  >
                    <span className="line-clamp-2 font-semibold break-words" dir="auto">
                      {thread.title || t('untitled')}
                    </span>
                    <span className="mt-auto flex items-center justify-between gap-2 text-sm text-mute">
                      <span aria-hidden="true" className="flex">
                        {last.map((a, i) => (
                          <AgentAvatar
                            key={a.agentId}
                            size="sm"
                            agent={byId.get(a.agentId) ?? { id: a.agentId, name: a.name }}
                            className={`ring-2 ring-surface ${i > 0 ? '-ms-1.5' : ''}`}
                          />
                        ))}
                      </span>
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
    </>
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
