'use client';

import { useTranslations } from 'next-intl';

import type { AgreedPrice, BillingPeriod, GivenPeriod } from '@/lib/price';

import { nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { PriceTag } from '../price-tag';
import { HINT, LABEL, SELECT } from '../ui/field';

/** What a paid plan costs an account now, for one period. */
export interface PriceChoice extends AgreedPrice {
  discountEndsOn: string | null;
}

export const isSpecial = (period: GivenPeriod): period is 'free' | 'lifetime' =>
  period === 'free' || period === 'lifetime';

/** RULE-159: for which period a paid plan is given, and what it costs. The server computed the price (RULE-160). */
export function PlanPeriod<T extends GivenPeriod = BillingPeriod>({
  period,
  price,
  special = false,
  onChange,
}: {
  period: T;
  /** Undefined: the plan has no price for this period (EC-316). */
  price: PriceChoice | undefined;
  /** RULE-169: the platform owner may also give the plan free or for life. */
  special?: boolean;
  onChange: (period: T) => void;
}) {
  const t = useTranslations('admin.price');
  return (
    <div>
      <label className={LABEL}>
        {t('period')}
        <select
          {...nonCredentialInputProps}
          name="period"
          value={period}
          onChange={(e) => onChange(e.target.value as T)}
          className={`mt-1 ${SELECT}`}
        >
          <option value="month">{t('period_month')}</option>
          <option value="year">{t('period_year')}</option>
          {special ? (
            <>
              <option value="free">{t('period_free')}</option>
              <option value="lifetime">{t('period_lifetime')}</option>
            </>
          ) : null}
        </select>
      </label>
      {isSpecial(period) ? (
        <p className={HINT}>{t(period === 'free' ? 'hint_free' : 'hint_lifetime')}</p>
      ) : price ? (
        <p className="mt-2 text-sm font-semibold" role="status" data-testid="plan-price">
          <PriceTag price={price} endsOn={price.discountEndsOn} />
        </p>
      ) : (
        <FormMessage kind="error">{t(`missing_${period as BillingPeriod}`)}</FormMessage>
      )}
    </div>
  );
}
