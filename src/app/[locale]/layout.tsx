import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';

import { themeForRequest } from '@/app/_server/theme';
import { directionOf } from '@/lib/i18n/config';
import { routing } from '@/lib/i18n/routing';
import { MOTION_COOKIE, parseMotion } from '@/lib/motion';

// Self-hosted fonts (SIL OFL 1.1), no third-party font requests (TD-003, ADR-020): IBM Plex Sans Arabic for text;
// Readex Pro for headings (CR-011), only weights 600 and 700. Each weight file declares its subsets with a
// unicode-range, so a page downloads only the Arabic and Latin files it needs (the subset-only files have no
// unicode-range and would hide one another).
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import '@fontsource/readex-pro/600.css';
import '@fontsource/readex-pro/700.css';
import '@/styles/globals.css';

// Private, per-owner pages: always rendered per request (session cookie, owner time zone).
export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale,
  });
  return {
    title: t('app.name'),
    description: t('app.tagline'),
    robots: { index: false, follow: false }, // private, single-owner app
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [theme, cookieStore] = await Promise.all([themeForRequest(), cookies()]);
  const motion = parseMotion(cookieStore.get(MOTION_COOKIE)?.value);

  return (
    // RULE-056: the document direction follows the locale. CR-011 FR-100: the theme comes from the owner's
    // settings (signed out: auto); CSS resolves auto with prefers-color-scheme, so no script is needed.
    <html lang={locale} dir={directionOf(locale)} data-theme={theme} data-movement={motion}>
      <body className="min-h-screen bg-bg text-ink antialiased">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
