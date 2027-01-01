'use client';

import { useLocale } from 'next-intl';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { CountUp } from './ui/count-up';

export function HomeNumber({ value }: { value: number }) {
  const number = new Intl.NumberFormat(intlLocaleOf(useLocale() as Locale));
  return <CountUp value={value} format={(n) => number.format(n)} />;
}
