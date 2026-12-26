'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { BillingPeriod } from '@/lib/price';

import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL, SELECT } from '../ui/field';
import { ReasonDialog, type StaffStep } from './reason-dialog';

export interface DiscountView {
  percent: number;
  appliesTo?: BillingPeriod | 'both';
  startsOn: string;
  endsOn: string;
}

/**
 * US-157 (API-206, API-248; RULE-160): the one discount of a plan or of a customer. A new one takes the place of the old
 * one. Platform owner only.
 */
export function DiscountPanel({
  of,
  discount,
  today,
}: {
  of: { planId: string } | { accountId: string };
  discount: DiscountView | null;
  /** `YYYY-MM-DD` in Riyadh. */
  today: string;
}) {
  const t = useTranslations('admin.discount');
  const router = useRouter();
  const id = useId();
  const [step, setStep] = useState<StaffStep | null>(null);
  const [done, setDone] = useState<'saved' | 'ended' | null>(null);
  const forPlan = 'planId' in of;
  const kind = forPlan ? 'plan' : 'account';

  function ask(value: DiscountView | null) {
    setDone(null);
    setStep({
      title: value ? t(`${kind}Title`, { percent: value.percent }) : t('endTitle'),
      help: t(value ? 'confirmHelp' : 'endHelp'),
      confirm: t(value ? 'save' : 'end'),
      danger: !value,
      request: (reason) => {
        if (forPlan)
          return { path: `/admin/plans/${of.planId}`, method: 'PATCH', body: { discount: value, reason } };
        const path = `/admin/accounts/${of.accountId}/discount`;
        return value
          ? { path, method: 'PUT', body: { ...value, reason } }
          : { path: `${path}?${new URLSearchParams({ reason }).toString()}`, method: 'DELETE' };
      },
      onDone: () => {
        setDone(value ? 'saved' : 'ended');
        router.refresh();
      },
    });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '');
    ask({
      percent: Number(text('percent')),
      ...(forPlan ? { appliesTo: text('appliesTo') as DiscountView['appliesTo'] } : {}),
      startsOn: text('startsOn'),
      endsOn: text('endsOn'),
    });
  }

  const day = (name: 'startsOn' | 'endsOn', value: string | undefined, min?: string) => (
    <label className={LABEL} htmlFor={`${id}-${name}`}>
      {t(name)}
      <input
        {...nonCredentialInputProps}
        id={`${id}-${name}`}
        name={name}
        type="date"
        required
        min={min}
        defaultValue={value}
        className={`mt-1 ${INPUT}`}
      />
    </label>
  );

  return (
    <section className={`mt-6 ${CARD} p-4 sm:p-5`} data-testid="discount">
      <SectionTitle>{t('title')}</SectionTitle>
      <p className={HINT}>{t(`${kind}Help`)}</p>
      {/* The key fills the fields again after a change. */}
      <form {...nonCredentialFormProps} key={JSON.stringify(discount)} onSubmit={onSubmit}>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className={LABEL}>
            {t('percent')}
            <input
              {...nonCredentialInputProps}
              name="percent"
              type="number"
              inputMode="numeric"
              required
              min={1}
              max={100}
              step={1}
              defaultValue={discount?.percent}
              className={`mt-1 ${INPUT}`}
            />
          </label>
          {forPlan ? (
            <label className={LABEL}>
              {t('appliesTo')}
              <select
                {...nonCredentialInputProps}
                name="appliesTo"
                defaultValue={discount?.appliesTo ?? 'both'}
                className={`mt-1 ${SELECT}`}
              >
                <option value="both">{t('applies_both')}</option>
                <option value="month">{t('applies_month')}</option>
                <option value="year">{t('applies_year')}</option>
              </select>
            </label>
          ) : (
            <span className="hidden sm:block" />
          )}
          {day('startsOn', discount?.startsOn ?? today)}
          {day('endsOn', discount?.endsOn, today)}
        </div>
        {done ? <FormMessage kind="success">{t(done)}</FormMessage> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="submit">{t('save')}</Button>
          {discount ? (
            <Button variant="danger" onClick={() => ask(null)}>
              {t('end')}
            </Button>
          ) : null}
        </div>
      </form>
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </section>
  );
}
