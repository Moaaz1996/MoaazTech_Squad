'use client';

import { useRouter } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL, SELECT } from '../ui/field';
import { Table } from '../ui/table';
import type { StaffPlace } from './account-places';
import { ReasonDialog, type StaffStep } from './reason-dialog';

type Kind = 'searches' | 'tasks';
/** Both have two decimals. */
const CURRENCIES = ['SAR', 'EUR'] as const;

/** API `AddOn`, with its end as text. */
export interface StaffAddOnView {
  id: string;
  placeId: string | null;
  kind: Kind;
  quantity: number;
  remaining: number | null;
  price: { amountMinor: number; currency: string };
  until: string;
}

/**
 * US-132 (API-208; RULE-135, SEC-079): extra web searches or tasks for an account, or for one member of a team, with a price
 * for the invoice. They end with the plan period.
 */
export function AccountAddOns({
  accountId,
  live,
  max,
  currency,
  places,
  addOns,
}: {
  accountId: string;
  /** The account works and has a running plan. */
  live: boolean;
  /** The most this staff member may give in one add-on. */
  max: Record<Kind, number>;
  /** Chosen at the start: the one of the place where the owner of the account is. */
  currency: string;
  /** Null for a personal account. */
  places: StaffPlace[] | null;
  addOns: StaffAddOnView[];
}) {
  const t = useTranslations('admin.addOns');
  const names = useTranslations('addOnNames');
  const format = useFormatter();
  const router = useRouter();
  const id = useId();
  const [kind, setKind] = useState<Kind>('searches');
  const [step, setStep] = useState<StaffStep | null>(null);
  const [done, setDone] = useState(false);
  const members = (places ?? []).filter((p) => p.state === 'member');
  const nameOf = (place: StaffPlace) => place.email ?? t('member', { n: members.indexOf(place) + 1 });
  const money = (price: StaffAddOnView['price']) =>
    format.number(price.amountMinor / 100, { style: 'currency', currency: price.currency });
  const forWhom = (placeId: string | null) => {
    if (placeId === null) return t('account');
    const place = members.find((p) => p.id === placeId);
    return place ? <bdi className="break-all">{nameOf(place)}</bdi> : t('formerMember');
  };

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const quantity = Number(values.get('quantity'));
    const price = {
      amountMinor: Math.round(Number(values.get('price')) * 100),
      currency: String(values.get('currency')),
    };
    const placeId = String(values.get('placeId') ?? '') || null;
    // One key for this step: when an answer is lost and the button is pressed again, nothing is given twice.
    const key = crypto.randomUUID();
    setDone(false);
    setStep({
      title: t('confirmTitle', {
        what: names(kind, { amount: format.number(quantity) }),
        price: money(price),
      }),
      help: t('confirmHelp'),
      confirm: t('save'),
      request: (reason) => ({
        path: `/admin/accounts/${accountId}/add-ons`,
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        body: { kind, quantity, price, placeId, reason },
      }),
      onDone: () => {
        form.reset();
        setKind('searches');
        setDone(true);
        router.refresh();
      },
    });
  }

  return (
    <section className={`mt-6 ${CARD} p-4 sm:p-5`} data-testid="account-add-ons">
      <SectionTitle>{t('title')}</SectionTitle>
      <p className={HINT}>{t('help')}</p>
      {live ? (
        <form {...nonCredentialFormProps} onSubmit={onSubmit}>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className={LABEL}>
              {t('kind')}
              <select
                {...nonCredentialInputProps}
                name="kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as Kind)}
                className={`mt-1 ${SELECT}`}
              >
                <option value="searches">{t('kind_searches')}</option>
                <option value="tasks">{t('kind_tasks')}</option>
              </select>
            </label>
            <div>
              <label className={LABEL} htmlFor={`${id}-quantity`}>
                {t('quantity')}
              </label>
              <input
                {...nonCredentialInputProps}
                id={`${id}-quantity`}
                name="quantity"
                type="number"
                inputMode="numeric"
                required
                min={1}
                max={max[kind]}
                step={1}
                aria-describedby={`${id}-quantity-hint`}
                className={`mt-1 ${INPUT}`}
              />
              <p id={`${id}-quantity-hint`} className={HINT}>
                {t('quantityHelp', { max: max[kind] })}
              </p>
            </div>
            <label className={LABEL}>
              {t('price')}
              <input
                {...nonCredentialInputProps}
                name="price"
                type="number"
                inputMode="decimal"
                required
                min={0}
                max={10_000_000}
                step={0.01}
                className={`mt-1 ${INPUT}`}
              />
            </label>
            <label className={LABEL}>
              {t('currency')}
              <select
                {...nonCredentialInputProps}
                name="currency"
                defaultValue={currency}
                className={`mt-1 ${SELECT}`}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            {places ? (
              <div className="sm:col-span-2">
                <label className={LABEL} htmlFor={`${id}-place`}>
                  {t('forWhom')}
                </label>
                <select
                  {...nonCredentialInputProps}
                  id={`${id}-place`}
                  name="placeId"
                  aria-describedby={`${id}-place-hint`}
                  className={`mt-1 ${SELECT}`}
                >
                  <option value="">{t('wholeTeam')}</option>
                  {members.map((p) => (
                    <option key={p.id} value={p.id}>
                      {nameOf(p)}
                    </option>
                  ))}
                </select>
                <p id={`${id}-place-hint`} className={HINT}>
                  {t('forWhomHelp')}
                </p>
              </div>
            ) : null}
          </div>
          {done ? <FormMessage kind="success">{t('done')}</FormMessage> : null}
          <Button type="submit" className="mt-4">
            {t('save')}
          </Button>
        </form>
      ) : (
        <p className="mt-3 text-sm">{t('noPlan')}</p>
      )}
      <div className="mt-5">
        <Table
          caption={t('list')}
          testId="add-on-list"
          rows={addOns}
          rowKey={(a) => a.id}
          rowHeader
          empty={t('empty')}
          columns={[
            {
              key: 'kind',
              header: t('kind'),
              cell: (a) => names(a.kind, { amount: format.number(a.quantity) }),
            },
            ...(places
              ? [{ key: 'who', header: t('forWhom'), cell: (a: StaffAddOnView) => forWhom(a.placeId) }]
              : []),
            {
              key: 'left',
              header: t('left'),
              cell: (a) => (a.remaining === null ? '-' : format.number(a.remaining)),
            },
            { key: 'price', header: t('price'), cell: (a) => <bdi>{money(a.price)}</bdi> },
            { key: 'until', header: t('until'), cell: (a) => <bdi>{a.until}</bdi> },
          ]}
        />
      </div>
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </section>
  );
}
