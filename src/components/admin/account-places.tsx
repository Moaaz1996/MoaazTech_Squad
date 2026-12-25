'use client';

import { useRouter } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';

import { nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { SectionTitle } from '../ui/card';
import { HINT, SELECT_INLINE } from '../ui/field';
import { Table } from '../ui/table';
import type { MemberPlanChoice } from './plan-form';
import { ReasonDialog, type StaffStep } from './reason-dialog';

/** API `Place`, with the address for staff who may see members. */
export interface StaffPlace {
  id: string;
  memberPlanId: string;
  planName: string;
  state: 'free' | 'invited' | 'member';
  email: string | null;
  tokenLimit: number | null;
  limits: { monthlyTokenLimit: number | null; activeTaskLimit: number };
  used: { tokens: number; activeTasks: number };
}

/** US-137 (API-232; RULE-139, EC-260): the places of a team, their use this month, and another member plan for one of them. */
export function AccountPlaces({
  accountId,
  places,
  memberPlans,
}: {
  accountId: string;
  places: StaffPlace[];
  memberPlans: MemberPlanChoice[];
}) {
  const t = useTranslations('admin.places');
  const format = useFormatter();
  const router = useRouter();
  const [step, setStep] = useState<StaffStep | null>(null);
  const [done, setDone] = useState(false);

  function change(place: StaffPlace, plan: MemberPlanChoice) {
    setDone(false);
    setStep({
      title: t('confirmTitle', { plan: plan.name }),
      help: t('confirmHelp'),
      confirm: t('save'),
      request: (reason) => ({
        path: `/admin/accounts/${accountId}/places`,
        method: 'PUT',
        body: { places: [{ placeId: place.id, memberPlanId: plan.id }], reason },
      }),
      onDone: () => {
        setDone(true);
        router.refresh();
      },
    });
  }
  const who = (place: StaffPlace) =>
    place.email ? (
      <bdi dir="ltr" className="break-all">
        {place.email}
      </bdi>
    ) : (
      t(`state_${place.state}`)
    );

  return (
    <section className="mt-8" aria-labelledby="places-title">
      <SectionTitle id="places-title">{t('title')}</SectionTitle>
      <p className={HINT}>{t('help')}</p>
      {done ? <FormMessage kind="success">{t('done')}</FormMessage> : null}
      <div className="mt-3">
        <Table
          caption={t('title')}
          captionHidden
          testId="account-places"
          rows={places}
          rowKey={(p) => p.id}
          rowHeader
          empty={t('empty')}
          columns={[
            { key: 'who', header: t('person'), cell: who },
            {
              key: 'plan',
              header: t('plan'),
              cell: (p) => (
                <select
                  {...nonCredentialInputProps}
                  aria-label={t('planOf', { person: p.email ?? t(`state_${p.state}`) })}
                  value={p.memberPlanId}
                  className={`text-sm ${SELECT_INLINE}`}
                  onChange={(e) => {
                    const plan = memberPlans.find((m) => m.id === e.target.value);
                    if (plan) change(p, plan);
                  }}
                >
                  {memberPlans.some((m) => m.id === p.memberPlanId) ? null : (
                    <option value={p.memberPlanId}>{p.planName}</option>
                  )}
                  {memberPlans.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ),
            },
            {
              key: 'tokens',
              header: t('tokens'),
              cell: (p) => {
                const limit = p.tokenLimit ?? p.limits.monthlyTokenLimit;
                return limit === null
                  ? format.number(p.used.tokens)
                  : t('of', { used: p.used.tokens, limit });
              },
            },
            {
              key: 'tasks',
              header: t('tasks'),
              cell: (p) => t('of', { used: p.used.activeTasks, limit: p.limits.activeTaskLimit }),
            },
          ]}
        />
      </div>
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </section>
  );
}
