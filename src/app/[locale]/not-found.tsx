import { useTranslations } from 'next-intl';

import { SignedOutFrame } from '@/components/signed-out-frame';
import { buttonClasses } from '@/components/ui/button';
import { Link } from '@/lib/i18n/navigation';

export default function NotFound() {
  const t = useTranslations('notFoundPage');
  return (
    <SignedOutFrame title={t('title')} intro={t('text')} testId="not-found">
      <p className="mt-6">
        <Link href="/" className={buttonClasses()}>
          {t('home')}
        </Link>
      </p>
    </SignedOutFrame>
  );
}
