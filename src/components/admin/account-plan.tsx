'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import { localDateRange } from '@/lib/time/local';
import { DEFAULT_TIME_ZONE } from '@/lib/time/zones';

import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL, SELECT } from '../ui/field';
import type { PlanChoice } from './account-actions';
import { ReasonDialog, type StaffStep } from './reason-dialog';

/**
 * US-127 (API-207; RULE-120, RULE-132, SEC-079): give an active account another plan, or its plan another last day. Until
 * online payment works this is how a customer goes on after a trial.
 */
export function AccountPlan({
  accountId,
  planId,
  plans,
  needsEnd,
}: {
  accountId: string;
  /** The plan the account has now. */
  planId: string | null;
  plans: PlanChoice[];
  /** Only the platform owner gives a plan without an end. */
  needsEnd: boolean;
}) {
  const t = useTranslations('admin.plan');
  const router = useRouter();
  const id = useId();
  const [chosen, setChosen] = useState(plans.find((p) => p.id === planId)?.id ?? plans[0]?.id ?? '');
  const [step, setStep] = useState<StaffStep | null>(null);
  const [done, setDone] = useState(false);
  const plan = plans.find((p) => p.id === chosen);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const day = String(new FormData(form).get('lastDay') ?? '');
    const endsAt = localDateRange(undefined, day || undefined, DEFAULT_TIME_ZONE).end;
    setDone(false);
    setStep({
      title: t('confirmTitle', { plan: plan?.name ?? '' }),
      help: t('confirmHelp'),
      confirm: t('save'),
      request: (reason) => ({
        path: `/admin/accounts/${accountId}/subscription`,
        method: 'PUT',
        body: { planId: chosen, ...(endsAt ? { endsAt: endsAt.toISOString() } : {}), reason },
      }),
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
            <div>
              <label className={LABEL} htmlFor={`${id}-day`}>
                {t('lastDay')}
              </label>
              <input
                {...nonCredentialInputProps}
                id={`${id}-day`}
                name="lastDay"
                type="date"
                required={needsEnd}
                aria-describedby={`${id}-day-hint`}
                className={`mt-1 ${INPUT}`}
              />
              <p id={`${id}-day-hint`} className={HINT}>
                {needsEnd
                  ? t('lastDayNeeded')
                  : plan && plan.trialDays !== null
                    ? t('lastDayTrial', { days: plan.trialDays })
                    : t('lastDayOptional')}
              </p>
            </div>
          </div>
          {done ? <FormMessage kind="success">{t('done')}</FormMessage> : null}
          <Button type="submit" className="mt-4">
            {t('save')}
          </Button>
        </form>
      ) : null}
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </section>
  );
}
