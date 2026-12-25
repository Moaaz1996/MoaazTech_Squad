'use client';

import { useLocale, useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { PAGE_TITLE } from '@/components/ui/card';
import { digestReference, withReference } from '@/lib/error-reference';
import type { Locale } from '@/lib/i18n/config';

/** RULE-125: a page that could not be shown gives the id that the Logs page knows. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations('pageError');
  const locale = useLocale() as Locale;
  const digest = typeof error === 'object' && error !== null && 'digest' in error ? error.digest : undefined;
  const reference = digestReference(typeof digest === 'string' ? digest : undefined);
  return (
    <main id="main" className="mx-auto max-w-5xl px-4 py-10">
      <h1 className={PAGE_TITLE}>{t('title')}</h1>
      <p role="alert" className="mt-4">
        {reference ? withReference(t('text'), reference, locale) : t('text')}
      </p>
      <Button className="mt-6" onClick={retry}>
        {t('retry')}
      </Button>
    </main>
  );
}
