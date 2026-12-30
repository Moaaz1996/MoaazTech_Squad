'use client';

import { useLocale, useTranslations } from 'next-intl';

import { LOCALES } from '@/lib/i18n/config';

import type { PublicPage } from './shell';

/** The other language. A plain link: the address of this page is not the one the router knows (next.config.ts). */
export function OtherLanguage({ page }: { page: PublicPage }) {
  const t = useTranslations('languageSwitch');
  const current = useLocale();
  const other = LOCALES.find((l) => l !== current) ?? 'en';
  return (
    // A full page load on purpose, so the language and the direction of the document change with it.
    <a
      href={page === 'home' ? `/${other}` : `/${other}/${page}`}
      lang={other}
      hrefLang={other}
      className="ld-nav-link"
      data-testid={`language-${other}`}
    >
      {t(other)}
    </a>
  );
}
