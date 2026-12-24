'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { AccountStatus } from '@/lib/account-menu';
import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { Dialog } from '../ui/dialog';
import { HINT, INPUT, LABEL, SELECT } from '../ui/field';
import { useSingleRun } from './use-single-run';

type Target = 'active' | 'read_only' | 'deactivated';

export interface PlanChoice {
  id: string;
  name: string;
  /** Null: a plan without an end. */
  trialDays: number | null;
  isDefault: boolean;
}

/**
 * CR-020 C3 (US-114, US-116; API-172; RULE-117, RULE-120, RULE-132): activate, set to read-only, deactivate. Every change
 * needs a reason, which goes to the audit log. `plans` is empty when the account already had a trial or plan: activating it
 * again never starts another one.
 */
export function AccountActions({
  accountId,
  name,
  status,
  state,
  plans,
}: {
  accountId: string;
  name: string;
  status: AccountStatus;
  state: 'read_only' | 'active' | 'deactivated' | 'deleting';
  plans: PlanChoice[];
}) {
  const t = useTranslations('admin.actions');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [target, setTarget] = useState<Target | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Target | null>(null);
  const [busy, run] = useSingleRun();

  if (state === 'deleting') return <p className={HINT}>{t('deleting')}</p>;

  function open(next: Target) {
    setError(null);
    setDone(null);
    setTarget(next);
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!target) return;
    const form = new FormData(e.currentTarget);
    const planId = String(form.get('planId') ?? '');
    const reason = String(form.get('reason') ?? '').trim();
    void run(async () => {
      setError(null);
      const res = await api(locale, `/staff/accounts/${accountId}/state`, {
        method: 'POST',
        body: { state: target, reason, ...(target === 'active' && planId ? { planId } : {}) },
      });
      if (!res.ok) return setError(res.problem.title);
      setDone(target);
      setTarget(null);
      router.refresh();
    });
  }

  // A new organization while no plan for organizations exists: teams are always paid (RULE-138).
  const noPlan = status === 'waiting' && plans.length === 0;
  const choosesPlan = target === 'active' && plans.length > 0;
  return (
    <section className={`${CARD} p-4 sm:p-5`} data-testid="account-actions">
      <SectionTitle>{t('title')}</SectionTitle>
      <p className={HINT}>{t(noPlan ? 'noPlan' : `now_${status}`)}</p>
      {done ? <FormMessage kind="success">{t(`done_${done}`)}</FormMessage> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {state !== 'active' && !noPlan ? <Button onClick={() => open('active')}>{t('active')}</Button> : null}
        {state !== 'read_only' ? (
          <Button variant="secondary" onClick={() => open('read_only')}>
            {t('read_only')}
          </Button>
        ) : null}
        {state !== 'deactivated' ? (
          <Button variant="danger" onClick={() => open('deactivated')}>
            {t('deactivated')}
          </Button>
        ) : null}
      </div>
      <Dialog
        open={target !== null}
        onClose={() => setTarget(null)}
        title={target ? t(`${target}_title`, { name }) : ''}
        description={target ? t(`${target}_help`) : undefined}
        size="sm"
        testId="account-state-dialog"
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setTarget(null)}>
              {t('cancel')}
            </Button>
            <Button
              type="submit"
              form={`${id}-form`}
              variant={target === 'deactivated' ? 'danger-solid' : 'primary'}
              loading={busy}
              data-testid="account-state-confirm"
            >
              {target ? t(target) : ''}
            </Button>
          </>
        }
      >
        <form {...nonCredentialFormProps} id={`${id}-form`} onSubmit={onSubmit}>
          {choosesPlan ? (
            <label className={LABEL}>
              {t('plan')}
              <select
                {...nonCredentialInputProps}
                name="planId"
                defaultValue={plans.find((p) => p.isDefault)?.id}
                className={`mt-1 ${SELECT}`}
              >
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.trialDays === null
                      ? t('planNoEnd', { name: p.name })
                      : t('planDays', { name: p.name, days: p.trialDays })}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className={`mt-4 ${LABEL}`}>
            {t('reason')}
            <textarea
              {...nonCredentialInputProps}
              name="reason"
              required
              maxLength={500}
              rows={3}
              dir="auto"
              className={`mt-1 ${INPUT}`}
            />
          </label>
          <p className={HINT}>{t('reasonHelp')}</p>
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        </form>
      </Dialog>
    </section>
  );
}
