'use client';

import { useTranslations } from 'next-intl';

import type { AgreedPrice, BillingPeriod } from '@/lib/price';

import { nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { PriceTag } from '../price-tag';
import { LABEL, SELECT } from '../ui/field';

/** What a paid plan costs an account now, for one period. */
export interface PriceChoice extends AgreedPrice {
  discountEndsOn: string | null;
}

/** RULE-159: for which period a paid plan is given, and what it costs. The server computed the price (RULE-160). */
export function PlanPeriod({
  period,
  price,
  onChange,
}: {
  period: BillingPeriod;
  /** Undefined: the plan has no price for this period (EC-316). */
  price: PriceChoice | undefined;
  onChange: (period: BillingPeriod) => void;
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
          onChange={(e) => onChange(e.target.value as BillingPeriod)}
          className={`mt-1 ${SELECT}`}
        >
          <option value="month">{t('period_month')}</option>
          <option value="year">{t('period_year')}</option>
        </select>
      </label>
      {price ? (
        <p className="mt-2 text-sm font-semibold" role="status" data-testid="plan-price">
          <PriceTag price={price} endsOn={price.discountEndsOn} />
        </p>
      ) : (
        <FormMessage kind="error">{t(`missing_${period}`)}</FormMessage>
      )}
    </div>
  );
}
