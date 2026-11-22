import { getTranslations, setRequestLocale } from 'next-intl/server';

import { Link } from '@/lib/i18n/navigation';

/** Home: entry to the conversations (US-013). */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const t = await getTranslations();
  return (
    <>
      <h1 className="text-3xl font-bold">{t('shell.welcomeTitle')}</h1>
      <p className="mt-2 text-slate-700">{t('app.tagline')}</p>
      <p className="mt-6 max-w-prose text-slate-700">{t('shell.welcomeBody')}</p>
      <Link
        href="/chat"
        className="mt-6 inline-block rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600"
      >
        {t('shell.openChat')}
      </Link>
    </>
  );
}
