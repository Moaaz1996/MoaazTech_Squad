'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import { lastDayOf, type GivenPeriod } from '@/lib/price';
import { localDateRange } from '@/lib/time/local';
import { DEFAULT_TIME_ZONE } from '@/lib/time/zones';

import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL, SELECT } from '../ui/field';
import type { PlanChoice } from './account-actions';
import { isSpecial, PlanPeriod } from './plan-period';
import { ReasonDialog, type StaffStep } from './reason-dialog';

/**
 * US-127 (API-207; RULE-120, RULE-132, SEC-079): give an active account another plan, or its plan another last day. Until
 * online payment works this is how a customer goes on after a trial.
 */
export function AccountPlan({
  accountId,
  planId,
  plans,
  today,
  special = false,
}: {
  accountId: string;
  /** The plan the account has now. */
  planId: string | null;
  plans: PlanChoice[];
  /** `YYYY-MM-DD` in Riyadh. */
  today: string;
  /** The platform owner may give it free or for life (RULE-169). */
  special?: boolean;
}) {
  const t = useTranslations('admin.plan');
  const router = useRouter();
  const id = useId();
  const [chosen, setChosen] = useState(plans.find((p) => p.id === planId)?.id ?? plans[0]?.id ?? '');
  const [step, setStep] = useState<StaffStep | null>(null);
  const [done, setDone] = useState(false);
  const plan = plans.find((p) => p.id === chosen);
  const [period, setPeriod] = useState<GivenPeriod>('month');
  const paid = plan?.kind === 'paid';
  const given = paid && isSpecial(period);
  const price = given ? undefined : plan?.prices.find((p) => p.period === period);
  const forLife = given && period === 'lifetime';

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const day = String(new FormData(form).get('lastDay') ?? '');
    const endsAt = localDateRange(undefined, day || undefined, DEFAULT_TIME_ZONE).end;
    setDone(false);
    if (paid && !price && !given) return; // the reason is already shown
    setStep({
      title: t('confirmTitle', { plan: plan?.name ?? '' }),
      help: t('confirmHelp'),
      confirm: t('save'),
      request: (reason) => ({
        path: `/admin/accounts/${accountId}/subscription`,
        method: 'PUT',
        body: {
          planId: chosen,
          ...(endsAt ? { endsAt: endsAt.toISOString() } : {}),
          ...(paid && price ? { period, expectedPriceMinor: price.priceMinor } : {}),
          ...(given ? { period } : {}),
          reason,
        },
      }),
      onProblem: (code) => {
        if (code === 'PRICE_CHANGED') router.refresh(); // EC-318: the page has the new price
      },
      onDone: () => {
        form.reset();
        setDone(true);
        router.refresh();
      },
    });
  }

  return (
    <section className={`mt-6 ${CARD} p-4 sm:p-5`} data-testid="account-plan">
      <SectionTitle>{t('title')}</SectionTitle>
      <p className={HINT}>{t(plans.length ? 'help' : 'none')}</p>
      {plans.length ? (
        <form {...nonCredentialFormProps} onSubmit={onSubmit}>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className={LABEL}>
              {t('plan')}
              <select
                {...nonCredentialInputProps}
                name="planId"
                value={chosen}
                onChange={(e) => setChosen(e.target.value)}
                className={`mt-1 ${SELECT}`}
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {paid ? (
              <PlanPeriod period={period} price={price} special={special} onChange={setPeriod} />
            ) : null}
            <div hidden={forLife}>
              <label className={LABEL} htmlFor={`${id}-day`}>
                {t('lastDay')}
              </label>
              <input
                {...nonCredentialInputProps}
                key={`${chosen}-${period}`}
                defaultValue={
                  paid && (period === 'month' || period === 'year') ? lastDayOf(period, today) : undefined
                }
                id={`${id}-day`}
                name="lastDay"
                type="date"
                required={paid && !forLife}
                disabled={forLife}
                aria-describedby={`${id}-day-hint`}
                className={`mt-1 ${INPUT}`}
              />
              <p id={`${id}-day-hint`} className={HINT}>
                {given
                  ? t('lastDayFree')
                  : paid
                    ? t('lastDayPaid')
                    : plan && plan.trialDays !== null
                      ? t('lastDayTrial', { days: plan.trialDays })
                      : t('lastDayOptional')}
              </p>
            </div>
          </div>
          {done ? <FormMessage kind="success">{t('done')}</FormMessage> : null}
          <Button type="submit" className="mt-4" disabled={paid && !price && !given}>
            {t('save')}
          </Button>
        </form>
      ) : null}
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </section>
  );
}
