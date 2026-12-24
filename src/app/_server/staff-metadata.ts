import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

/** The browser title of the portal, so that its tabs are not mistaken for the customer app. */
export async function staffMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale === 'ar' ? 'ar' : 'en', namespace: 'admin' });
  return { title: t('name'), robots: { index: false, follow: false } };
}
