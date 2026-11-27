import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { LanguageSwitch } from '@/components/language-switch';
import { Link } from '@/lib/i18n/navigation';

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
        <p className="text-lg font-bold text-brand-700">{app('name')}</p>
        <LanguageSwitch />
      </header>
      <main id="main" className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p
          className="mt-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900"
          data-testid="privacy-draft"
        >
          {t('draft')}
        </p>
        <p className="mt-2 text-sm text-slate-700">{t('updated')}</p>
        {SECTIONS.map(([title, paragraphs]) => (
          <section key={title} className="mt-6" aria-labelledby={`privacy-${title}`}>
            <h2 id={`privacy-${title}`} className="text-lg font-semibold">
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
          <Link href="/" className="font-medium text-brand-700 underline">
            {t('back')}
          </Link>
        </p>
      </main>
    </>
  );
}
