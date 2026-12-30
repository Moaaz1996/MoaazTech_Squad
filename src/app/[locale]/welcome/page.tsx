import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { publicContactEmail } from '@/app/_server/public-contact';
import { publicMetadata } from '@/app/_server/public-metadata';
import { Landing } from '@/components/landing/landing';

import '@/styles/landing.css';

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return publicMetadata((await params).locale, 'landing', '');
}

/** US-159 (FR-179, RULE-162): the public page of the product. `/ar` and `/en` show it to visitors (next.config.ts). */
export default async function WelcomePage({ params }: Params) {
  setRequestLocale((await params).locale);
  const c = container();
  return <Landing signUpOpen={c.signUp.open} contactEmail={await publicContactEmail(c.globalDb)} />;
}
