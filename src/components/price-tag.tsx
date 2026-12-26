import { useFormatter, useTranslations } from 'next-intl';

import { PLATFORM_CURRENCY } from '@/lib/currency';
import type { AgreedPrice } from '@/lib/price';

/** Cents as an amount in US dollars, in the language of the page. */
export function useDollars(): (minor: number) => string {
  const format = useFormatter();
  return (minor) => format.number(minor / 100, { style: 'currency', currency: PLATFORM_CURRENCY });
}

/** RULE-160: the price for the period; with a discount also the normal one crossed out and the last day of the offer. */
export function PriceTag({ price, endsOn }: { price: AgreedPrice; endsOn?: string | null }) {
  const t = useTranslations('price');
  const format = useFormatter();
  const dollars = useDollars();
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      {price.discountPercent > 0 ? (
        <s className="text-mute">
          <span className="sr-only">{t('normal')} </span>
          <bdi>{dollars(price.listPriceMinor)}</bdi>
        </s>
      ) : null}
      <span>{t(price.period, { price: dollars(price.priceMinor) })}</span>
      {price.discountPercent > 0 && endsOn ? (
        <span className="text-xs text-mute">
          {t('until', {
            percent: price.discountPercent,
            date: format.dateTime(new Date(`${endsOn}T12:00:00Z`), { dateStyle: 'medium', timeZone: 'UTC' }),
          })}
        </span>
      ) : null}
    </span>
  );
}
