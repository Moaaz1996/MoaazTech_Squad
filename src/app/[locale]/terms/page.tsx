import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { LegalPage } from '@/components/legal-page';

/**
 * CR-020 C2 (RULE-101, FR-144): the terms of use a person accepts at sign-up. Draft: the lawyer's text replaces it before
 * production (OQ-31); a changed text needs a new `TERMS_VERSION` (lib/legal.ts).
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t('termsPage.metaTitle')} · ${t('app.name')}` };
}

const SECTIONS = [
  ['serviceTitle', ['service1', 'service2']],
  ['accountTitle', ['account1', 'account2']],
  ['aiTitle', ['ai1', 'ai2']],
  ['contentTitle', ['content1', 'content2']],
  ['useTitle', ['use1']],
  ['endTitle', ['end1']],
  ['contactTitle', ['contact']],
] as const;

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalPage namespace="termsPage" sections={SECTIONS} />;
}
