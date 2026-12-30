import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { publicContactEmail } from '@/app/_server/public-contact';
import { publicMetadata } from '@/app/_server/public-metadata';
import { Demo } from '@/components/landing/demo';

import '@/styles/landing.css';
import '@/styles/sales.css';

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return publicMetadata((await params).locale, 'demo', '/demo');
}

/** US-165 (FR-185, RULE-168): recorded sample conversations; no AI is called. */
export default async function DemoPage({ params }: Params) {
  setRequestLocale((await params).locale);
  const c = container();
  return <Demo signUpOpen={c.signUp.open} contactEmail={await publicContactEmail(c.globalDb)} />;
}
