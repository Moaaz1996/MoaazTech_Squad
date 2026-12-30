'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { yearSaving, type BillingPeriod } from '@/lib/price';
import type { PublicPlan } from '@/lib/public-plan';

import { nonCredentialInputProps } from '../form-fields';
import { useDollars } from '../price-tag';
import { MainButton, Reveal } from './parts';
import { PublicShell } from './shell';

const PERIODS = ['month', 'year'] as const satisfies readonly BillingPeriod[];

function Check() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PlanCard({ plan, wanted, contact }: { plan: PublicPlan; wanted: BillingPeriod; contact: boolean }) {
  const t = useTranslations('prices');
  const arabic = useLocale() === 'ar';
  const format = useFormatter();
  const dollars = useDollars();
  const team = plan.accountType === 'organization';
  // EC-339: a plan with only one price shows that one, whatever is chosen above.
  const price = plan.prices.find((p) => p.period === wanted) ?? plan.prices[0];
  const month = plan.prices.find((p) => p.period === 'month');
  const saving =
    price?.period === 'year' && month ? yearSaving(month.priceMinor, price.priceMinor)?.percent : null;
  const names = plan.agents.map((a) => (arabic ? a.ar : a.en));
  const gigabytes = plan.storageBytes / 1024 ** 3;
  const facts = [
    team ? t('people', { count: plan.seatLimit }) : t('onePerson'),
    plan.agentLimit >= names.length && names.length > 0
      ? t('allAgents', { count: names.length })
      : t('agents', { count: plan.agentLimit }),
    t('searches', { count: plan.searchLimit }),
    t('tasks', { count: plan.taskLimit }),
    ...(plan.storageBytes > 0
      ? [
          gigabytes >= 1
            ? t('storageGb', { size: Math.round(gigabytes * 10) / 10 })
            : t('storageMb', { size: Math.round(plan.storageBytes / 1024 ** 2) }),
        ]
      : []),
  ];
  return (
    <article className="sp-card" data-kind={plan.kind} data-testid="public-plan">
      <h2>
        <bdi>{arabic ? plan.nameAr : plan.nameEn}</bdi>
      </h2>
      <p className="sp-for">{t(team ? 'forTeam' : 'forOne')}</p>
      <div className="sp-price">
        {plan.kind === 'trial' ? (
          <>
            <strong>{t('free')}</strong>
            <span>{t('days', { count: plan.trialDays ?? 0 })}</span>
          </>
        ) : price ? (
          <>
            {price.discountPercent > 0 ? (
              <s>
                <span className="sr-only">{t('normal')} </span>
                <bdi>{dollars(price.listPriceMinor)}</bdi>
              </s>
            ) : null}
            <strong key={price.period} className="sp-amount">
              <bdi>{dollars(price.priceMinor)}</bdi>
            </strong>
            <span>{t(price.period)}</span>
          </>
        ) : (
          <strong className="sp-ask">{t('onRequest')}</strong>
        )}
      </div>
      <p className="sp-offer">
        {price && price.discountPercent > 0 && price.discountEndsOn
          ? t('offer', {
              percent: price.discountPercent,
              date: format.dateTime(new Date(`${price.discountEndsOn}T12:00:00Z`), {
                dateStyle: 'medium',
                timeZone: 'UTC',
              }),
            })
          : saving
            ? t('save', { percent: saving })
            : null}
      </p>
      <ul className="sp-facts">
        {facts.map((fact) => (
          <li key={fact}>
            <Check />
            {fact}
          </li>
        ))}
      </ul>
      {names.length > 0 ? (
        <details className="sp-agents">
          <summary>{t('whichAgents')}</summary>
          <p>{format.list(names)}</p>
        </details>
      ) : null}
      <p className="sp-how">{plan.kind === 'paid' ? t(contact ? 'startPaid' : 'startPaidLater') : null}</p>
    </article>
  );
}

/** US-164 (FR-184, RULE-167): every plan the platform owner made, for visitors. `plans` null: they could not be read (EC-338). */
export function Prices({
  plans,
  signUpOpen,
  contactEmail,
}: {
  plans: PublicPlan[] | null;
  signUpOpen: boolean;
  contactEmail: string | null;
}) {
  const t = useTranslations('prices');
  const [period, setPeriod] = useState<BillingPeriod>('month');
  const both = PERIODS.every((p) => plans?.some((plan) => plan.prices.some((x) => x.period === p)));
  return (
    <PublicShell page="prices" signUpOpen={signUpOpen} contactEmail={contactEmail}>
      <section className="sp-top">
        <h1 className="ld-heading ld-rise">{t('title')}</h1>
        <p className="ld-text ld-rise ld-rise-2">{t('intro')}</p>
        {both ? (
          <div role="radiogroup" aria-label={t('period')} className="sp-switch" data-period={period}>
            {PERIODS.map((p) => (
              <label key={p}>
                <input
                  {...nonCredentialInputProps}
                  type="radio"
                  name="period"
                  value={p}
                  checked={period === p}
                  onChange={() => setPeriod(p)}
                  className="sr-only"
                />
                {t(`period_${p}`)}
              </label>
            ))}
          </div>
        ) : null}
      </section>
      {plans?.length ? (
        <div className="sp-cards" data-count={Math.min(3, plans.length)}>
          {plans.map((plan, i) => (
            <Reveal key={i} delay={i % 3}>
              <PlanCard plan={plan} wanted={period} contact={contactEmail !== null} />
              <MainButton signUpOpen={signUpOpen} />
            </Reveal>
          ))}
        </div>
      ) : (
        <div className="sp-soon" data-testid="prices-soon">
          <p>{t('soon')}</p>
          <MainButton signUpOpen={signUpOpen} />
        </div>
      )}
      <section className="sp-notes" aria-labelledby="prices-notes">
        <h2 id="prices-notes">{t('notesTitle')}</h2>
        <dl>
          {(['key', 'currency', 'end', 'data'] as const).map((note) => (
            <div key={note}>
              <dt>{t(`note_${note}`)}</dt>
              <dd>{t(`note_${note}Text`)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </PublicShell>
  );
}
