'use client';

import { useLocale, useTranslations } from 'next-intl';

import { LOCALES } from '@/lib/i18n/config';

/** The other language. A plain link: the address of this page is not the one the router knows (next.config.ts). */
export function OtherLanguage({ className, testId }: { className?: string; testId?: boolean }) {
  const t = useTranslations('languageSwitch');
  const current = useLocale();
  const other = LOCALES.find((l) => l !== current) ?? 'en';
  return (
    // A full page load on purpose, so the language and the direction of the document change with it.
    <a
      href={`/${other}`}
      lang={other}
      hrefLang={other}
      className={className}
      data-testid={testId ? `language-${other}` : undefined}
    >
      {t(other)}
    </a>
  );
}
