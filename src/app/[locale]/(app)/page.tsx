import { getTranslations, setRequestLocale } from 'next-intl/server';

/** Home (placeholder until chat arrives in slice 3). */
export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  const t = await getTranslations();
  return (
    <>
      <h1 className="text-3xl font-bold">{t('shell.welcomeTitle')}</h1>
      <p className="mt-2 text-slate-700">{t('app.tagline')}</p>
      <p className="mt-6 max-w-prose text-slate-700">{t('shell.welcomeBody')}</p>
    </>
  );
}
