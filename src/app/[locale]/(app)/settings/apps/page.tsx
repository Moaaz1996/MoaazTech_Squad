import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { AppLinks, type LinkOutcome } from '@/components/app-links';

const OUTCOMES: readonly LinkOutcome[] = ['connected', 'cancelled', 'administrator', 'missing', 'failed'];

/** CR-035 (US-147, US-153; API-257..API-261, API-268): the person's own calendars at Microsoft and Google. */
export default async function AppLinksPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const { result, app } = await searchParams;
  const c = container();
  const [overview, agents] = await Promise.all([
    c.apps.overview(user.accountId),
    c.agents.list(user.accountId, { enabled: true }),
  ]);
  return (
    <AppLinks
      key={overview.connections.map((x) => x.id).join()}
      initial={overview}
      agents={agents.map((a) => ({
        id: a.id,
        name: locale === 'ar' ? a.nameAr : a.nameEn,
        coordinator: a.slug === 'coordinator',
      }))}
      hasCoordinator={agents.some((a) => a.slug === 'coordinator')}
      outcome={OUTCOMES.find((o) => o === result) ?? null}
      outcomeProvider={app === 'google' ? 'google' : app === 'microsoft' ? 'microsoft' : null}
    />
  );
}
