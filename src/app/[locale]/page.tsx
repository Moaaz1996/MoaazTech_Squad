import { useTranslations } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';

import { LanguageSwitch } from '@/components/language-switch';

/** Slice 0 app shell: header with the language switch and an accessible main region. */
export default function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations();

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:rounded-md focus:bg-white focus:px-4 focus:py-2"
      >
        {t('shell.skipToContent')}
      </a>
      <header className="border-b border-slate-200 bg-white" aria-label={t('shell.headerLabel')}>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <p className="text-lg font-bold text-brand-700">{t('app.name')}</p>
          <LanguageSwitch />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-10">
        <h1 className="text-3xl font-bold">{t('shell.welcomeTitle')}</h1>
        <p className="mt-2 text-slate-700">{t('app.tagline')}</p>
        <p className="mt-6 max-w-prose text-slate-700">{t('shell.welcomeBody')}</p>
      </main>
      <footer className="mx-auto max-w-5xl px-4 pb-8 text-sm text-slate-600">{t('shell.footer')}</footer>
    </>
  );
}
