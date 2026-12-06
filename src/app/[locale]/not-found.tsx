import { useTranslations } from 'next-intl';

import { Link } from '@/lib/i18n/navigation';
import { PAGE_TITLE } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';

export default function NotFound() {
  const t = useTranslations();
  return (
    <main id="main" className="mx-auto max-w-5xl px-4 py-10">
      <h1 className={PAGE_TITLE}>{t('errors.NOT_FOUND')}</h1>
      <p className="mt-4">
        <Link href="/" className={LINK}>
          {t('app.name')}
        </Link>
      </p>
    </main>
  );
}
