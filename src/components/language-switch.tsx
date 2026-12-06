'use client';

import { useLocale, useTranslations } from 'next-intl';

import { LOCALES, type Locale } from '@/lib/i18n/config';
import { Link, usePathname } from '@/lib/i18n/navigation';

/**
 * US-050: switches between Arabic (RTL) and English (LTR) and keeps the current page.
 * Plain links, so it works without JavaScript; each language name is shown in its own language.
 */
export function LanguageSwitch() {
  const t = useTranslations('languageSwitch');
  const current = useLocale() as Locale;
  const pathname = usePathname();

  return (
    <nav aria-label={t('label')}>
      <ul className="flex items-center gap-2">
        {LOCALES.map((locale) => (
          <li key={locale}>
            <Link
              href={pathname}
              locale={locale}
              lang={locale}
              hrefLang={locale}
              aria-current={locale === current ? 'true' : undefined}
              data-testid={`language-${locale}`}
              className={
                locale === current
                  ? 'rounded-control press bg-brand-gradient-strong px-3 py-1.5 text-sm font-semibold text-on-brand shadow-card'
                  : 'rounded-control px-3 py-1.5 text-sm font-medium text-accent underline-offset-4 hover:underline'
              }
            >
              {t(locale)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
