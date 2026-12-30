import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { publicContactEmail } from '@/app/_server/public-contact';
import { publicMetadata } from '@/app/_server/public-metadata';
import { publicPlans } from '@/app/_server/public-plans';
import { Prices } from '@/components/landing/prices';

import '@/styles/landing.css';
import '@/styles/sales.css';

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return publicMetadata((await params).locale, 'prices', '/prices');
}

/** US-164 (FR-184, RULE-167): a change of a plan in the portal is here with the next visit. */
export default async function PricesPage({ params }: Params) {
  setRequestLocale((await params).locale);
  const c = container();
  const [plans, contactEmail] = await Promise.all([publicPlans(c.globalDb), publicContactEmail(c.globalDb)]);
  return <Prices plans={plans} signUpOpen={c.signUp.open} contactEmail={contactEmail} />;
}
