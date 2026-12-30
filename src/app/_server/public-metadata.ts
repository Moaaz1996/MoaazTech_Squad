import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { getTranslations } from 'next-intl/server';

import { LOCALES } from '@/lib/i18n/config';

/** CR-029, CR-033: search engines may list the public pages, but not on a Vercel address (staging, previews; DEV-265). */
export async function publicMetadata(
  locale: string,
  namespace: 'landing' | 'prices' | 'demo',
  path: '' | '/prices' | '/demo',
): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace });
  const host = (await headers()).get('host') ?? '';
  const listed = host.includes('.') && !host.endsWith('.vercel.app');
  const origin = `https://${host}`;
  const title = t('metaTitle');
  const description = t('metaDescription');
  return {
    title,
    description,
    robots: { index: listed, follow: listed },
    alternates: {
      canonical: `${origin}/${locale}${path}`,
      languages: Object.fromEntries(LOCALES.map((l) => [l, `${origin}/${l}${path}`])),
    },
    openGraph: { type: 'website', title, description, locale },
  };
}
