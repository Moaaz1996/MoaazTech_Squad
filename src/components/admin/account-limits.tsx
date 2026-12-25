'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL } from '../ui/field';
import { ReasonDialog, type StaffStep } from './reason-dialog';

type LimitName =
  'seats' | 'storageBytes' | 'activeTasks' | 'agents' | 'invitationsPerDay' | 'platformSearchesPerMonth';
type Limits = Record<LimitName, number | null>;

const MEGABYTE = 1024 * 1024;
/** `organization`: only for a team. Tasks and searches of a team are its totals, which its owner divides (RULE-157). */
const FIELDS: readonly { key: LimitName; min: number; max: number; organization?: true }[] = [
  { key: 'seats', min: 1, max: 10_000, organization: true },
  { key: 'invitationsPerDay', min: 0, max: 50, organization: true },
  { key: 'agents', min: 1, max: 100 },
  { key: 'storageBytes', min: 0, max: 10_000_000 },
  { key: 'activeTasks', min: 0, max: 1000 },
  { key: 'platformSearchesPerMonth', min: 0, max: 100_000 },
];
/** Storage is typed in megabytes. */
const shown = (key: LimitName, value: number | null) =>
  value === null ? null : key === 'storageBytes' ? Math.round(value / MEGABYTE) : value;
const stored = (key: LimitName, text: string) => {
  if (text.trim() === '') return null;
  return key === 'storageBytes' ? Number(text) * MEGABYTE : Number(text);
};

/**
 * CR-020 C3 (US-116; API-173; RULE-124, ADR-040 §5): limits of this account alone. An empty field follows the plan. Lowering a
 * limit never removes anything (EC-217).
 */
export function AccountLimits({
  accountId,
  type,
  own,
  plan,
}: {
  accountId: string;
  type: 'individual' | 'organization';
  own: Limits;
  plan: Limits;
}) {
  const t = useTranslations('admin.limits');
  const router = useRouter();
  const ids = useId();
  const [step, setStep] = useState<StaffStep | null>(null);
  const [done, setDone] = useState(false);
  const team = type === 'organization';
  const fields = FIELDS.filter((f) => !f.organization || team);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // Only what was changed, so a storage limit that is not a whole number of megabytes stays exact.
    const limits = Object.fromEntries(
      fields.flatMap(({ key }) => {
        const text = String(form.get(key) ?? '');
        return text.trim() === String(shown(key, own[key]) ?? '') ? [] : [[key, stored(key, text)]];
      }),
    );
    setDone(false);
    setStep({
      title: t('confirmTitle'),
      help: t('confirmHelp'),
      confirm: t('save'),
      request: (reason) => ({
        path: `/staff/accounts/${accountId}/limits`,
        method: 'PUT',
        body: { limits, reason },
      }),
      onDone: () => {
        setDone(true);
        router.refresh();
      },
    });
  }

  return (
    <section className={`mt-6 ${CARD} p-4 sm:p-5`} data-testid="account-limits">
      <SectionTitle>{t('title')}</SectionTitle>
      <p className={HINT}>
        {t('help')} {team ? t('teamHelp') : null}
      </p>
      <form {...nonCredentialFormProps} key={JSON.stringify(own)} onSubmit={onSubmit}>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(({ key, min, max }) => {
            const planned = shown(key, plan[key]);
            return (
              <div key={key}>
                <label className={LABEL} htmlFor={`${ids}-${key}`}>
                  {t(key)}
                </label>
                <input
                  {...nonCredentialInputProps}
                  id={`${ids}-${key}`}
                  name={key}
                  type="number"
                  inputMode="numeric"
                  min={min}
                  max={max}
                  step={1}
                  defaultValue={shown(key, own[key]) ?? ''}
                  aria-describedby={`${ids}-${key}-plan`}
                  className={`mt-1 ${INPUT}`}
                />
                <p id={`${ids}-${key}-plan`} className={HINT}>
                  {planned === null ? t('noPlan') : t('plan', { value: planned })}
                </p>
              </div>
            );
          })}
        </div>
        {done ? <FormMessage kind="success">{t('done')}</FormMessage> : null}
        <Button type="submit" className="mt-4">
          {t('save')}
        </Button>
      </form>
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </section>
  );
}
