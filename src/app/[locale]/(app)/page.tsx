import { getTranslations, setRequestLocale } from 'next-intl/server';

import { buttonClasses } from '@/components/ui/button';
import { CARD } from '@/components/ui/card';
import { Icon } from '@/components/ui/icons';
import { LogoMark } from '@/components/ui/logo';
import { Link } from '@/lib/i18n/navigation';

/** Home: entry to the conversations (US-013), restyled as the Night Studio welcome card (CR-011). */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const t = await getTranslations();
  return (
    <section
      aria-labelledby="home-title"
      className={`${CARD} relative animate-card-in overflow-hidden p-6 sm:p-10`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -end-24 -top-24 size-72 rounded-full bg-accent-soft blur-3xl"
      />
      <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center">
        <LogoMark size={72} />
        <div className="min-w-0">
          <h1
            id="home-title"
            className="font-display text-3xl leading-10 font-bold sm:text-4xl sm:leading-[48px]"
          >
            {t('shell.welcomeTitle')}
          </h1>
          <p className="mt-1 text-lg font-medium text-mute">{t('app.tagline')}</p>
        </div>
      </div>
      <p className="relative mt-6 max-w-prose leading-7">{t('shell.welcomeBody')}</p>
      <Link href="/chat" className={`relative mt-6 ${buttonClasses('primary')}`}>
        <Icon name="chat" size={18} />
        {t('shell.openChat')}
      </Link>
    </section>
  );
}
