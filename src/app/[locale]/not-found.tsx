import { useTranslations } from 'next-intl';

import { Link } from '@/lib/i18n/navigation';

export default function NotFound() {
  const t = useTranslations();
  return (
    <main id="main" className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-2xl font-bold">{t('errors.NOT_FOUND')}</h1>
      <p className="mt-4">
        <Link href="/" className="text-brand-700 underline">
          {t('app.name')}
        </Link>
      </p>
    </main>
  );
}
