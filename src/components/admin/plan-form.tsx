'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment, useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { centsOf, yearSaving, type BillingPeriod } from '@/lib/price';

import { api, type Problem } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { useDollars } from '../price-tag';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL, SELECT } from '../ui/field';
import { Toggle } from '../ui/toggle';
import { DiscountFields, discountOf } from './discount-panel';
import { ReasonDialog, type StaffStep } from './reason-dialog';
import { useSingleRun } from './use-single-run';

export interface PlanView {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  kind: 'trial' | 'paid' | 'internal';
  accountType: 'individual' | 'organization';
  trialDays: number | null;
  isDefaultTrial: boolean;
  limits: {
    seatLimit: number;
    enabledAgentLimit: number;
    invitationsPerDay: number;
    storageQuotaBytes: number;
    activeTaskLimit: number;
    platformSearchMonthlyLimit: number;
    monthlyTokenLimit: number | null;
  };
  agents: { all: boolean; agentIds: string[] };
  filesAndCalendars: boolean;
  mail: boolean;
  prices: { month: number | null; year: number | null };
  archivedAt: string | null;
}
export interface AgentChoice {
  id: string;
  name: string;
  enabled: boolean;
}

const MEGABYTE = 1024 * 1024;
const problemText = ({ title, detail }: Problem) => (detail ? `${title} ${detail}` : title);

/**
 * US-127, US-137, US-142 (API-205, API-206; RULE-132, RULE-145, RULE-157): the numbers of a plan and its list of agents. The
 * tasks and searches of a team plan are totals; the owner of the team divides them between the members. Platform owner only.
 */
export function PlanForm({
  agents,
  plan,
  today,
}: { agents: AgentChoice[] } & (
  | { plan: PlanView; today?: undefined }
  /** A new plan; the day in Riyadh for its discount. */
  | { plan?: undefined; today: string }
)) {
  const t = useTranslations('admin.plans');
  const discountText = useTranslations('admin.discount');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [type, setType] = useState(plan?.accountType ?? 'individual');
  const [askedKind, setKind] = useState(plan?.kind ?? 'paid');
  const kind = type === 'organization' && !plan ? 'paid' : askedKind; // teams are always paid (RULE-138)
  const [isDefault, setDefault] = useState(plan?.isDefaultTrial ?? false);
  const [all, setAll] = useState(plan?.agents.all ?? false);
  const [ids, setIds] = useState(plan?.agents.agentIds ?? []);
  /** RULE-154: until somebody changes it, on for a paid plan. */
  const [calendars, setCalendars] = useState<boolean | null>(plan?.filesAndCalendars ?? null);
  const [mail, setMail] = useState(plan?.mail ?? false);
  const [agentLimit, setAgentLimit] = useState(plan?.limits.enabledAgentLimit ?? 3);
  const [step, setStep] = useState<StaffStep | null>(null);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, run] = useSingleRun();
  const team = type === 'organization';
  const limits = plan?.limits;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    if (!all && ids.length === 0) return setMessage({ kind: 'error', text: t('needAgents') });
    const discount = plan || kind !== 'paid' ? null : discountOf(form);
    void run(async () => {
      setMessage(null);
      const res = await api(locale, plan ? `/admin/plans/${plan.id}` : '/admin/plans', {
        method: plan ? 'PATCH' : 'POST',
        body: {
          ...(plan ? {} : { kind, accountType: type }),
          nameEn: text('nameEn'),
          nameAr: text('nameAr'),
          ...(kind === 'trial' ? { trialDays: Number(text('trialDays')), isDefaultTrial: isDefault } : {}),
          limits: {
            seatLimit: team ? Number(text('seatLimit')) : 1,
            enabledAgentLimit: Number(text('enabledAgentLimit')),
            invitationsPerDay: team
              ? Number(text('invitationsPerDay'))
              : (plan?.limits.invitationsPerDay ?? 0),
            storageQuotaBytes: Number(text('storageMegabytes')) * MEGABYTE,
            activeTaskLimit: Number(text('activeTaskLimit')),
            platformSearchMonthlyLimit: Number(text('platformSearchMonthlyLimit')),
            ...(team ? {} : { monthlyTokenLimit: Number(text('monthlyTokenLimit')) || null }),
          },
          agents: { all, agentIds: all ? [] : ids },
          ...(kind === 'paid'
            ? { prices: { month: centsOf(text('priceMonth')), year: centsOf(text('priceYear')) } }
            : {}),
          filesAndCalendars: calendars ?? kind === 'paid',
          mail,
          ...(discount ? { discount } : {}),
        },
      });
      if (!res.ok) return setMessage({ kind: 'error', text: problemText(res.problem) });
      if (!plan) return router.push(`/${locale}/admin/plans`);
      setMessage({ kind: 'success', text: t('saved') });
      router.refresh();
    });
  }

  const input = (name: string, props: React.InputHTMLAttributes<HTMLInputElement>, hint?: string) => (
    <div>
      <label className={LABEL} htmlFor={`${id}-${name}`}>
        {t(name)}
      </label>
      <input
        {...nonCredentialInputProps}
        id={`${id}-${name}`}
        name={name}
        required
        {...props}
        aria-describedby={hint ? `${id}-${name}-hint` : undefined}
        className={`mt-1 ${INPUT}`}
      />
      {hint ? (
        <p id={`${id}-${name}-hint`} className={HINT}>
          {hint}
        </p>
      ) : null}
    </div>
  );
  const amount = (name: string, value: number, min: number, max: number, hint?: string) =>
    input(name, { type: 'number', min, max, step: 1, defaultValue: value }, hint);

  return (
    <form {...nonCredentialFormProps} onSubmit={onSubmit} className="grid gap-6" data-testid="plan-form">
      <section className={`${CARD} grid gap-4 p-4 sm:grid-cols-2 sm:p-5`}>
        <div className="sm:col-span-2">
          <SectionTitle>{t('about')}</SectionTitle>
        </div>
        {input('nameEn', { maxLength: 60, dir: 'auto', defaultValue: plan?.nameEn })}
        {input('nameAr', { maxLength: 60, dir: 'auto', defaultValue: plan?.nameAr })}
        {plan ? null : (
          <>
            <label className={LABEL}>
              {t('accountType')}
              <select
                {...nonCredentialInputProps}
                value={type}
                onChange={(e) => setType(e.target.value as PlanView['accountType'])}
                className={`mt-1 ${SELECT}`}
              >
                <option value="individual">{t('type_individual')}</option>
                <option value="organization">{t('type_organization')}</option>
              </select>
            </label>
            {team ? null : (
              <label className={LABEL}>
                {t('kind')}
                <select
                  {...nonCredentialInputProps}
                  value={kind}
                  onChange={(e) => setKind(e.target.value as PlanView['kind'])}
                  className={`mt-1 ${SELECT}`}
                >
                  <option value="paid">{t('kind_paid')}</option>
                  <option value="trial">{t('kind_trial')}</option>
                </select>
              </label>
            )}
          </>
        )}
        {kind === 'trial' ? (
          <>
            {amount('trialDays', plan?.trialDays ?? 14, 1, 365, t('trialDaysHelp'))}
            <Toggle
              id={`${id}-default`}
              label={t('isDefaultTrial')}
              hint={t('isDefaultTrialHelp')}
              checked={isDefault}
              disabled={plan?.isDefaultTrial}
              onChange={(e) => setDefault(e.target.checked)}
            />
          </>
        ) : null}
      </section>

      {kind === 'paid' ? <Prices initial={plan?.prices} /> : null}
      {kind === 'paid' && !plan ? (
        <section className={`${CARD} p-4 sm:p-5`} data-testid="plan-discount">
          <SectionTitle>{discountText('title')}</SectionTitle>
          <p className={HINT}>{discountText('newHelp')}</p>
          <DiscountFields forPlan optional discount={null} today={today} />
        </section>
      ) : null}

      <section className={`${CARD} p-4 sm:p-5`} data-testid="plan-agents">
        <SectionTitle>{t('agents')}</SectionTitle>
        <div className="mt-3 max-w-xs">
          {input(
            'enabledAgentLimit',
            {
              type: 'number',
              min: 1,
              max: 100,
              step: 1,
              defaultValue: agentLimit,
              onChange: (e) => setAgentLimit(e.target.valueAsNumber),
            },
            t('enabledAgentLimitHelp'),
          )}
        </div>
        <Toggle
          id={`${id}-all`}
          className="mt-5"
          label={t('allAgents')}
          hint={t('allAgentsHelp')}
          checked={all}
          onChange={(e) => setAll(e.target.checked)}
        />
        {all ? null : <AgentPicker agents={agents} ids={ids} limit={agentLimit} onChange={setIds} />}
        {plan ? <p className={HINT}>{t('agentsKeep')}</p> : null}
      </section>

      <section className={`${CARD} grid gap-4 p-4 sm:grid-cols-2 sm:p-5`}>
        <div className="sm:col-span-2">
          <SectionTitle>{t('limits')}</SectionTitle>
          <p className={HINT}>{t('limitsHelp')}</p>
        </div>
        {team ? (
          <>
            {amount('seatLimit', limits?.seatLimit ?? 5, 2, 10_000)}
            {amount('invitationsPerDay', limits?.invitationsPerDay ?? 5, 0, 50)}
          </>
        ) : null}
        {amount(
          'storageMegabytes',
          Math.round((limits?.storageQuotaBytes ?? 1024 * MEGABYTE) / MEGABYTE),
          0,
          100_000_000,
        )}
        {/* The key starts them again with the usual numbers of the other kind of plan. */}
        <Fragment key={type}>
          {amount(
            'activeTaskLimit',
            limits?.activeTaskLimit ?? (team ? 25 : 5),
            0,
            1000,
            team ? t('teamTotalHelp') : undefined,
          )}
          {amount(
            'platformSearchMonthlyLimit',
            limits?.platformSearchMonthlyLimit ?? (team ? 1500 : 300),
            0,
            100_000,
            team ? t('teamTotalHelp') : undefined,
          )}
        </Fragment>
        {team
          ? null
          : input(
              'monthlyTokenLimit',
              {
                type: 'number',
                min: 1,
                step: 1,
                required: false,
                defaultValue: limits?.monthlyTokenLimit ?? '',
              },
              t('monthlyTokenLimitHelp'),
            )}
      </section>

      <section className={`${CARD} p-4 sm:p-5`} data-testid="plan-apps">
        <Toggle
          id={`${id}-calendars`}
          label={t('filesAndCalendars')}
          hint={t('filesAndCalendarsHelp')}
          checked={calendars ?? kind === 'paid'}
          onChange={(e) => setCalendars(e.target.checked)}
        />
        <Toggle
          id={`${id}-mail`}
          className="mt-4"
          label={t('mail')}
          hint={t('mailHelp')}
          checked={mail}
          onChange={(e) => setMail(e.target.checked)}
        />
      </section>

      <section className={`${CARD} p-4 sm:p-5`}>
        {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy}>
            {t(plan ? 'save' : 'create')}
          </Button>
          {plan && !plan.isDefaultTrial && plan.kind !== 'internal' ? (
            <Button
              variant={plan.archivedAt ? 'secondary' : 'danger'}
              onClick={() => {
                const key = plan.archivedAt ? 'restore' : 'archive';
                setStep({
                  title: t(`${key}Title`),
                  help: t(`${key}Help`),
                  confirm: t(key),
                  danger: key === 'archive',
                  noReason: true,
                  request: () => ({
                    path: `/admin/plans/${plan.id}`,
                    method: 'PATCH',
                    body: { archived: key === 'archive' },
                  }),
                  onDone: () => {
                    setMessage({ kind: 'success', text: t('saved') });
                    router.refresh();
                  },
                });
              }}
            >
              {t(plan.archivedAt ? 'restore' : 'archive')}
            </Button>
          ) : null}
        </div>
      </section>
      <ReasonDialog step={step} onClose={() => setStep(null)} />
    </form>
  );
}

/** RULE-159: the price for a month and for a year. An empty one means that the plan cannot be given for that period. */
function Prices({ initial }: { initial: PlanView['prices'] | undefined }) {
  const t = useTranslations('admin.plans');
  const dollars = useDollars();
  const id = useId();
  const typed = (minor: number | null | undefined) =>
    typeof minor === 'number' ? (minor / 100).toFixed(2) : '';
  const [month, setMonth] = useState(typed(initial?.month));
  const [year, setYear] = useState(typed(initial?.year));
  const cents = { month: centsOf(month), year: centsOf(year) };
  const saving = cents.month !== null && cents.year !== null ? yearSaving(cents.month, cents.year) : null;
  const field = (period: BillingPeriod, value: string, onChange: (value: string) => void) => {
    const name = period === 'month' ? 'priceMonth' : 'priceYear';
    return (
      <label className={LABEL} htmlFor={`${id}-${name}`}>
        {t(name)}
        <input
          {...nonCredentialInputProps}
          id={`${id}-${name}`}
          name={name}
          type="number"
          inputMode="decimal"
          min={0}
          max={10_000_000}
          step={0.01}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`mt-1 ${INPUT}`}
        />
      </label>
    );
  };
  return (
    <section className={`${CARD} grid gap-4 p-4 sm:grid-cols-2 sm:p-5`} data-testid="plan-prices">
      <div className="sm:col-span-2">
        <SectionTitle>{t('prices')}</SectionTitle>
        <p className={HINT}>{t('pricesHelp')}</p>
      </div>
      {field('month', month, setMonth)}
      {field('year', year, setYear)}
      <p className="text-sm sm:col-span-2" role="status">
        {cents.month === null || cents.year === null
          ? null
          : saving
            ? t('yearSaves', { amount: dollars(saving.minor), percent: saving.percent })
            : t('yearSavesNothing')}
      </p>
    </section>
  );
}

/** The ordered list of a plan: customers see the agents in this order (RULE-145). */
function AgentPicker({
  agents,
  ids,
  limit,
  onChange,
}: {
  agents: AgentChoice[];
  ids: string[];
  /** How many the customer can choose; NaN while the field is empty. */
  limit: number;
  onChange: (ids: string[]) => void;
}) {
  const t = useTranslations('admin.plans');
  const others = agents.filter((a) => !ids.includes(a.id));
  function up(index: number) {
    const next = [...ids];
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(index - 1, 0, moved);
    onChange(next);
  }
  const name = (agent: AgentChoice | undefined, agentId: string) => (
    <span className="min-w-0 flex-1">
      <bdi>{agent?.name ?? agentId}</bdi>
      {agent && !agent.enabled ? <span className="text-mute"> ({t('agentOff')})</span> : null}
    </span>
  );
  return (
    <div className="mt-4 grid gap-6 sm:grid-cols-2">
      <div>
        <h3 className={LABEL}>{t('inPlan', { count: ids.length })}</h3>
        <p className={HINT} role="status">
          {ids.length === 0
            ? t('inPlanEmpty')
            : limit >= 1
              ? t(ids.length > limit ? 'customerChooses' : 'customerGetsAll', { limit, count: ids.length })
              : null}
        </p>
        <ol className="mt-2 divide-y divide-line" data-testid="plan-agent-list">
          {ids.map((agentId, index) => {
            const agent = agents.find((a) => a.id === agentId);
            return (
              <li key={agentId} className="flex items-center gap-2 py-2 text-sm">
                {name(agent, agentId)}
                {index > 0 ? (
                  <Button variant="ghost" size="xs" onClick={() => up(index)}>
                    {t('moveUp')}
                    <span className="sr-only"> {agent?.name}</span>
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => onChange(ids.filter((other) => other !== agentId))}
                >
                  {t('remove')}
                  <span className="sr-only"> {agent?.name}</span>
                </Button>
              </li>
            );
          })}
        </ol>
      </div>
      <div>
        <h3 className={LABEL}>{t('notInPlan')}</h3>
        {others.length === 0 ? <p className={HINT}>{t('notInPlanEmpty')}</p> : null}
        <ul className="mt-2 divide-y divide-line">
          {others.map((agent) => (
            <li key={agent.id} className="flex items-center gap-2 py-2 text-sm">
              {name(agent, agent.id)}
              <Button variant="ghost" size="xs" onClick={() => onChange([...ids, agent.id])}>
                {t('add')}
                <span className="sr-only"> {agent.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
