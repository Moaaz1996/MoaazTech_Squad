import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { LanguageSwitch } from '@/components/language-switch';
import { LINK } from '@/components/ui/field';
import { Logo } from '@/components/ui/logo';
import { Link } from '@/lib/i18n/navigation';
import { SECTION_TITLE } from '@/components/ui/card';

/**
 * Public privacy policy for the app and its Telegram bot (ADR-012 phase 05 task: Telegram requires a privacy
 * policy; no Telegram data is used to train or develop AI models). Linked from the sign-in page, the Telegram
 * settings and the bot description. Draft text for the owner to review.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t('privacyPage.metaTitle')} · ${t('app.name')}` };
}

const SECTIONS = [
  ['whoTitle', ['who']],
  ['dataTitle', ['data1', 'data2', 'data3', 'data4']],
  ['useTitle', ['use1', 'use2', 'use3']],
  ['processorsTitle', ['processors']],
  ['telegramTitle', ['telegram']],
  ['retentionTitle', ['retention']],
  ['rightsTitle', ['rights']],
  ['securityTitle', ['security']],
  ['contactTitle', ['contact']],
] as const;

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('privacyPage');
  const app = await getTranslations('app');
  return (
    <>
      <header className="mx-auto flex max-w-3xl items-center justify-between px-4 pt-6">
        <Link href="/" aria-label={app('name')}>
          <Logo size={36} />
        </Link>
        <LanguageSwitch />
      </header>
      <main id="main" className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-2xl leading-8 font-bold sm:text-[28px] sm:leading-9">
          {t('title')}
        </h1>
        <p
          className="mt-3 rounded-control border border-warn/40 bg-warn-bg px-3 py-2 text-sm text-warn"
          data-testid="privacy-draft"
        >
          {t('draft')}
        </p>
        <p className="mt-2 text-sm text-mute">{t('updated')}</p>
        {SECTIONS.map(([title, paragraphs]) => (
          <section key={title} className="mt-6" aria-labelledby={`privacy-${title}`}>
            <h2 id={`privacy-${title}`} className={SECTION_TITLE}>
              {t(title)}
            </h2>
            {paragraphs.map((p) => (
              <p key={p} className="mt-2">
                {t(p)}
              </p>
            ))}
          </section>
        ))}
        <p className="mt-8">
          <Link href="/" className={LINK}>
            {t('back')}
          </Link>
        </p>
      </main>
    </>
  );
}
