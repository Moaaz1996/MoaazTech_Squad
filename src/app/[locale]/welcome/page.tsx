import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { publicContactEmail } from '@/app/_server/public-contact';
import { Landing } from '@/components/landing/landing';
import { LOCALES } from '@/lib/i18n/config';

import '@/styles/landing.css';

type Params = { params: Promise<{ locale: string }> };

/** CR-029: search engines may list this page, but not on a Vercel address (staging, previews). */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'landing' });
  const host = (await headers()).get('host') ?? '';
  const listed = host.includes('.') && !host.endsWith('.vercel.app');
  const origin = `https://${host}`;
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    robots: { index: listed, follow: listed },
    alternates: {
      canonical: `${origin}/${locale}`,
      languages: Object.fromEntries(LOCALES.map((l) => [l, `${origin}/${l}`])),
    },
    openGraph: { type: 'website', title: t('metaTitle'), description: t('metaDescription'), locale },
  };
}

/** US-159 (FR-179, RULE-162): the public page of the product. `/ar` and `/en` show it to visitors (next.config.ts). */
export default async function WelcomePage({ params }: Params) {
  setRequestLocale((await params).locale);
  const c = container();
  return <Landing signUpOpen={c.signUp.open} contactEmail={await publicContactEmail(c.globalDb)} />;
}
