import { useTranslations } from 'next-intl';

import type { AgreedPrice } from '@/lib/price';

import { PriceTag } from './price-tag';
import { CARD, SectionTitle } from './ui/card';

/** US-156 (RULE-159): what the owner of the account has and pays, and until when. */
export function PlanSettings({
  name,
  live,
  price,
  ends,
}: {
  name: string;
  live: boolean;
  /** Null: a trial, or a plan from before prices. */
  price: AgreedPrice | null;
  ends: string | null;
}) {
  const t = useTranslations('yourPlan');
  return (
    <section aria-labelledby="your-plan" className={`${CARD} mt-6 p-4 sm:p-5`} data-testid="your-plan">
      <SectionTitle id="your-plan">{t('title')}</SectionTitle>
      <p className="mt-2 font-semibold">
        <bdi>{name}</bdi>
      </p>
      {price ? (
        <p className="mt-1 text-sm">
          <PriceTag price={price} />
        </p>
      ) : null}
      {ends ? <p className="mt-1 text-sm text-mute">{t(live ? 'ends' : 'ended', { date: ends })}</p> : null}
    </section>
  );
}
