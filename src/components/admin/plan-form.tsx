'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api, type Problem } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL, SELECT } from '../ui/field';
import { Toggle } from '../ui/toggle';
import { ReasonDialog, ReasonField, reasonOf, type StaffStep } from './reason-dialog';
import { useSingleRun } from './use-single-run';

export interface PlanView {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  kind: 'trial' | 'paid' | 'internal';
  accountType: 'individual' | 'organization' | 'member';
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
  /** Missing on a member plan. */
  agents?: { all: boolean; agentIds: string[] };
  /** Only on a team plan (RULE-139). */
  memberPlanId?: string;
  archivedAt: string | null;
}
export interface AgentChoice {
  id: string;
  name: string;
  enabled: boolean;
}
export interface MemberPlanChoice {
  id: string;
  name: string;
}

const MEGABYTE = 1024 * 1024;
const problemText = ({ title, detail }: Problem) => (detail ? `${title} ${detail}` : title);

/**
 * US-127, US-137, US-142 (API-205, API-206; RULE-132, RULE-139, RULE-145): the numbers of a plan and its list of agents. A team
 * plan names the member plan of its places; tasks, searches and AI tokens of a team are those of its member plans. Owner only.
 */
export function PlanForm({
  plan,
  agents,
  memberPlans,
}: {
  plan?: PlanView;
  agents: AgentChoice[];
  memberPlans: MemberPlanChoice[];
}) {
  const t = useTranslations('admin.plans');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [type, setType] = useState(plan?.accountType ?? 'individual');
  const [askedKind, setKind] = useState(plan?.kind ?? 'paid');
  const kind = type !== 'individual' && !plan ? 'paid' : askedKind; // teams are always paid (RULE-138)
  const [isDefault, setDefault] = useState(plan?.isDefaultTrial ?? false);
  const [all, setAll] = useState(plan?.agents?.all ?? false);
  const [ids, setIds] = useState(plan?.agents?.agentIds ?? []);
  const [agentLimit, setAgentLimit] = useState(plan?.limits.enabledAgentLimit ?? 3);
  const [step, setStep] = useState<StaffStep | null>(null);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, run] = useSingleRun();
  const personal = type === 'individual';
  const team = type === 'organization';
  const limits = plan?.limits;
  const member = type === 'member';

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    if (!member && !all && ids.length === 0) return setMessage({ kind: 'error', text: t('needAgents') });
    void run(async () => {
      setMessage(null);
      const res = await api(locale, plan ? `/admin/plans/${plan.id}` : '/admin/plans', {
        method: plan ? 'PATCH' : 'POST',
        body: {
          ...(plan ? {} : { code: text('code'), kind, accountType: type }),
          nameEn: text('nameEn'),
          nameAr: text('nameAr'),
          ...(kind === 'trial' ? { trialDays: Number(text('trialDays')), isDefaultTrial: isDefault } : {}),
          limits: {
            seatLimit: team ? Number(text('seatLimit')) : 1,
            enabledAgentLimit: member ? 1 : Number(text('enabledAgentLimit')),
            invitationsPerDay: team
              ? Number(text('invitationsPerDay'))
              : (plan?.limits.invitationsPerDay ?? 0),
            storageQuotaBytes: member ? 0 : Number(text('storageMegabytes')) * MEGABYTE,
            activeTaskLimit: team ? (limits?.activeTaskLimit ?? 0) : Number(text('activeTaskLimit')),
            platformSearchMonthlyLimit: team
              ? (limits?.platformSearchMonthlyLimit ?? 0)
              : Number(text('platformSearchMonthlyLimit')),
            ...(team ? {} : { monthlyTokenLimit: Number(text('monthlyTokenLimit')) || null }),
          },
          ...(member ? {} : { agents: { all, agentIds: all ? [] : ids } }),
          ...(team ? { memberPlanId: text('memberPlanId') } : {}),
          reason: reasonOf(form),
        },
      });
      if (!res.ok) return setMessage({ kind: 'error', text: problemText(res.problem) });
      if (!plan) return router.push(`/${locale}/admin/plans`);
      const reason = element.elements.namedItem('reason');
      if (reason instanceof HTMLTextAreaElement) reason.value = '';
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
            {input('code', { pattern: '[a-z0-9\\-]{2,40}', maxLength: 40 }, t('codeHelp'))}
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
                <option value="member">{t('type_member')}</option>
              </select>
            </label>
            {personal ? (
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
            ) : null}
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

      {member ? null : (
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
      )}

      <section className={`${CARD} grid gap-4 p-4 sm:grid-cols-2 sm:p-5`}>
        <div className="sm:col-span-2">
          <SectionTitle>{t('limits')}</SectionTitle>
          <p className={HINT}>{t(member ? 'memberLimitsHelp' : 'limitsHelp')}</p>
        </div>
        {team ? (
          <>
            {amount('seatLimit', limits?.seatLimit ?? 5, 2, 10_000)}
            {amount('invitationsPerDay', limits?.invitationsPerDay ?? 5, 0, 50)}
            <div>
              <label className={LABEL} htmlFor={`${id}-member-plan`}>
                {t('memberPlan')}
              </label>
              <select
                {...nonCredentialInputProps}
                id={`${id}-member-plan`}
                name="memberPlanId"
                defaultValue={plan?.memberPlanId}
                aria-describedby={`${id}-member-plan-hint`}
                className={`mt-1 ${SELECT}`}
              >
                {memberPlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <p id={`${id}-member-plan-hint`} className={HINT}>
                {t('memberPlanHelp')}
              </p>
            </div>
          </>
        ) : null}
        {member
          ? null
          : amount(
              'storageMegabytes',
              Math.round((limits?.storageQuotaBytes ?? 1024 * MEGABYTE) / MEGABYTE),
              0,
              100_000_000,
            )}
        {team ? null : (
          <>
            {amount('activeTaskLimit', limits?.activeTaskLimit ?? 5, 0, 1000)}
            {amount('platformSearchMonthlyLimit', limits?.platformSearchMonthlyLimit ?? 300, 0, 100_000)}
            {input(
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
          </>
        )}
      </section>

      <section className={`${CARD} p-4 sm:p-5`}>
        <ReasonField />
        {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
        <div className="mt-4 flex flex-wrap gap-2">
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
                  request: (reason) => ({
                    path: `/admin/plans/${plan.id}`,
                    method: 'PATCH',
                    body: { archived: key === 'archive', reason },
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
