'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { BillingPeriod } from '@/lib/price';
import type { PublicPlan } from '@/lib/public-plan';

import { bothPeriods, PERIODS, usePlanOffer } from './plan-offer';
import { PriceTag } from './price-tag';
import { Card } from './ui/card';
import { Chip } from './ui/chip';
import { EmptyState } from './ui/empty-state';
import { LINK } from './ui/field';
import { SegmentedControl } from './ui/segmented-control';

function PlanCard({
  plan,
  wanted,
  current,
}: {
  plan: PublicPlan;
  wanted: BillingPeriod;
  current: string | null;
}) {
  const t = useTranslations('prices');
  const ty = useTranslations('yourPlan');
  const format = useFormatter();
  const { name, audience, price, saving, names, facts } = usePlanOffer(plan, wanted);
  return (
    <Card as="li" data-testid="settings-plan">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-xl font-bold">
          <bdi>{name}</bdi>
        </h2>
        {name === current ? <Chip tone="ok">{ty('current')}</Chip> : null}
      </div>
      <p className="text-sm text-mute">{audience}</p>
      <p className="mt-3 font-display text-lg font-semibold">
        {price ? (
          <PriceTag price={{ ...price, period: price.period }} endsOn={price.discountEndsOn} />
        ) : (
          t('onRequest')
        )}
      </p>
      {saving ? <p className="text-sm text-ok">{t('save', { percent: saving })}</p> : null}
      <ul className="mt-3 list-disc space-y-1 ps-5 text-sm">
        {facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
      {names.length > 0 ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-accent">{t('whichAgents')}</summary>
          <p className="mt-1 text-mute">{format.list(names)}</p>
        </details>
      ) : null}
    </Card>
  );
}

/** The paid plans for a signed-in customer (DEV-277), in the look of the app. */
export function PlanList({
  plans,
  current,
  contactEmail,
}: {
  plans: PublicPlan[];
  /** The name of the running plan, or null. */
  current: string | null;
  contactEmail: string | null;
}) {
  const t = useTranslations('yourPlan');
  const tp = useTranslations('prices');
  const [period, setPeriod] = useState<BillingPeriod>('month');
  if (plans.length === 0) return <EmptyState icon="info">{t('noPlans')}</EmptyState>;
  return (
    <>
      {bothPeriods(plans) ? (
        <SegmentedControl
          name="period"
          label={tp('period')}
          options={PERIODS.map((p) => ({ value: p, label: tp(`period_${p}`) }))}
          value={period}
          onChange={setPeriod}
        />
      ) : null}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {plans.map((plan, i) => (
          <PlanCard key={i} plan={plan} wanted={period} current={current} />
        ))}
      </ul>
      {contactEmail ? (
        <p className="mt-4 text-sm">
          {t('how')}{' '}
          <a href={`mailto:${contactEmail}`} className={LINK}>
            <bdi>{contactEmail}</bdi>
          </a>
        </p>
      ) : null}
      <p className="mt-2 text-sm text-mute">{tp('note_keyText')}</p>
    </>
  );
}
