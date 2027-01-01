import { useFormatter, useTranslations } from 'next-intl';

import { Link } from '@/lib/i18n/navigation';
import type { AgreedPrice } from '@/lib/price';

import { PriceTag } from './price-tag';
import { Card, SectionTitle } from './ui/card';
import { Chip } from './ui/chip';
import { LINK } from './ui/field';

type Status = 'trial' | 'active' | 'none';

/** US-156 (RULE-159): what the account has, what its owner pays, and until when. */
export function PlanSummary({
  name,
  status,
  price,
  ends,
  daysLeft,
}: {
  name: string | null;
  /** `none`: no plan, or it has ended. */
  status: string;
  /** Null: a trial, a plan without a price, or a person who is not the owner. */
  price: AgreedPrice | null;
  ends: string | null;
  daysLeft: number | null;
}) {
  const t = useTranslations('yourPlan');
  const known: Status = status === 'trial' || status === 'active' ? status : 'none';
  return (
    <Card as="section" aria-label={t('title')} data-testid="your-plan">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-display text-2xl font-bold">
          <bdi>{name ?? t('noPlan')}</bdi>
        </p>
        {name ? (
          <Chip tone={known === 'none' ? 'err' : known === 'trial' ? 'info' : 'ok'}>
            {t(`status_${known}`)}
          </Chip>
        ) : null}
      </div>
      {price ? (
        <p className="mt-2">
          <PriceTag price={price} />
        </p>
      ) : null}
      {name ? (
        <p className="mt-2 text-sm text-mute">
          {ends ? t(known === 'none' ? 'ended' : 'ends', { date: ends }) : t('noEnd')}
          {daysLeft !== null ? ` (${t('daysLeft', { days: daysLeft })})` : null}
        </p>
      ) : null}
      <p className="mt-4 text-sm">
        {t('change')}{' '}
        <Link href="/settings/plan/all" className={LINK}>
          {t('seePrices')}
        </Link>
      </p>
    </Card>
  );
}

export interface PlanLimit {
  key: 'members' | 'agents' | 'searches' | 'tasks' | 'storage';
  used: number;
  limit: number;
}

const GIGABYTE = 1024 ** 3;

/** The cards of the limits. The numbers say it, the bar only repeats it. */
export function LimitCards({
  items,
  extraSearches,
  columns = 'sm:grid-cols-2',
}: {
  items: PlanLimit[];
  extraSearches: number;
  columns?: string;
}) {
  const t = useTranslations('yourPlan');
  const format = useFormatter();
  const amount = ({ key }: PlanLimit, value: number) =>
    key === 'storage'
      ? format.number(value / GIGABYTE, { style: 'unit', unit: 'gigabyte', maximumFractionDigits: 2 })
      : format.number(value);
  return (
    <ul className={`mt-3 grid gap-3 ${columns}`}>
      {items.map((item) => {
        const percent =
          item.limit > 0 ? Math.min(100, (item.used / item.limit) * 100) : item.used > 0 ? 100 : 0;
        return (
          <Card as="li" key={item.key} data-testid={`plan-limit-${item.key}`}>
            <h3 className="text-sm text-mute">{t(`limit_${item.key}`)}</h3>
            <p className="mt-1 font-display text-lg font-semibold tabular-nums">
              {t('of', { used: amount(item, item.used), limit: amount(item, item.limit) })}
            </p>
            <div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2">
              <div
                className={`h-full rounded-full ${percent >= 100 ? 'bg-err' : percent >= 80 ? 'bg-warn' : 'bg-brand-gradient-strong'}`}
                style={{ width: `${percent}%` }}
              />
            </div>
            {item.key === 'searches' && extraSearches > 0 ? (
              <p className="mt-2 text-sm">{t('extraSearches', { count: extraSearches })}</p>
            ) : null}
          </Card>
        );
      })}
    </ul>
  );
}

/** Each limit of the plan with what is used. */
export function PlanLimits({ items, extraSearches }: { items: PlanLimit[]; extraSearches: number }) {
  const t = useTranslations('yourPlan');
  return (
    <section aria-labelledby="plan-limits" className="mt-8" data-testid="plan-limits">
      <SectionTitle id="plan-limits">{t('limits')}</SectionTitle>
      <LimitCards items={items} extraSearches={extraSearches} />
      <p className="mt-3 text-sm text-mute">{t('limitsHelp')}</p>
    </section>
  );
}
