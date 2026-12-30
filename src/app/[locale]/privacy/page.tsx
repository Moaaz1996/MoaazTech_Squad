import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { LegalPage } from '@/components/legal-page';

/**
 * Public privacy policy for the app and its Telegram bot (ADR-012 phase 05 task: Telegram requires a privacy
 * policy; no Telegram data is used to train or develop AI models). Linked from the sign-in page, the Telegram
 * settings, the sign-up form and the bot description. CR-020 C2: written for every customer, with the sign-up's bot check and
 * the sentence of RULE-130 on stored knowledge. Draft: the lawyer's text replaces it before production (OQ-31); a changed
 * text needs a new `TERMS_VERSION` (lib/legal.ts).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t('privacyPage.metaTitle')} · ${t('app.name')}` };
}

const SECTIONS = [
  ['whoTitle', ['who']],
  ['dataTitle', ['data1', 'data2', 'data3', 'data4', 'data5']],
  ['useTitle', ['use1', 'use2', 'use3', 'use4']],
  ['processorsTitle', ['processors']],
  ['telegramTitle', ['telegram']],
  ['teamsTitle', ['teams']],
  ['appsTitle', ['apps']],
  ['retentionTitle', ['retention']],
  ['rightsTitle', ['rights']],
  ['securityTitle', ['security']],
  ['contactTitle', ['contact']],
] as const;

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalPage namespace="privacyPage" sections={SECTIONS} />;
}
