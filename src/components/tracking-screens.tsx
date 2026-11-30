'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import {
  TrackingFields,
  draftReady,
  draftToBody,
  type TrackingAgent,
  type TrackingDraft,
} from './tracking-form';
import { nonCredentialFormProps } from './form-fields';

/** API ScheduledTask and TaskRun (openapi.yaml). */
export interface TaskView {
  id: string;
  agentId: string;
  topic: string;
  frequency: 'daily' | 'weekly' | 'monthly';
  localTime: string;
  weekdays?: number[];
  monthDay?: number | null;
  channels: ('in_app' | 'email' | 'telegram')[];
  status: 'active' | 'paused';
  pausedReason?: 'owner' | 'agent_disabled' | null;
  nextRunAt?: string | null;
  lastRun?: RunView | null;
}

interface RunView {
  id: string;
  scheduledFor: string;
  status: 'pending' | 'running' | 'succeeded' | 'retrying' | 'failed' | 'skipped';
  attempt: number;
  errorCode?: string | null;
  newItems?: number;
  finishedAt?: string | null;
}

type Msg = { kind: 'error' | 'success'; text: string } | null;

/** Run failure and skip reasons with a localised text (tracking.reason_*). */
const REASONS = new Set([
  'AI_BUSY',
  'AI_KEY_INVALID',
  'AI_OUT_OF_CREDIT',
  'AI_RATE_LIMITED',
  'AI_REQUEST_TOO_LARGE',
  'AI_REPLY_INCOMPLETE',
  'NO_AI_CONNECTION',
  'WEB_UNAVAILABLE',
  'WEB_NOT_CONFIGURED',
  'INTERNAL_ERROR',
  'MISSED',
  'TASK_PAUSED',
  'AGENT_DISABLED',
  'BUDGET_HARD_STOP',
]);

const EMPTY: TrackingDraft = {
  agentId: '',
  topic: '',
  frequency: 'daily',
  weekdays: [],
  monthDay: 1,
  localTime: '08:00',
  email: false,
  telegram: false,
};

/**
 * Scheduled tracking (US-028..US-031): create a task for an agent (RULE-026: ≤ 20 active, monthly days 1–28),
 * see its next run in the owner's time zone (RULE-027), pause, resume, delete, and the run history with
 * retries, skipped runs and failure reasons (RULE-028).
 */
export function TrackingScreen({
  initial,
  agents,
  timeZone,
  telegramLinked,
}: {
  initial: TaskView[];
  agents: TrackingAgent[];
  timeZone: string;
  telegramLinked: boolean;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [tasks, setTasks] = useState(initial);
  const [draft, setDraft] = useState<TrackingDraft>(EMPTY);
  const [message, setMessage] = useState<Msg>(null);
  const [saving, setSaving] = useState(false);
  const format = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  });
  const when = (iso: string) => format.format(new Date(iso));
  const agentName = (id: string) => {
    const a = agents.find((x) => x.id === id);
    return a ? (locale === 'ar' ? a.nameAr : a.nameEn) : '';
  };
  const active = tasks.filter((x) => x.status === 'active').length;

  async function reload() {
    const res = await api<TaskView[]>(locale, '/scheduled-tasks');
    if (res.ok) setTasks(res.data);
  }

  async function create() {
    setSaving(true);
    setMessage(null);
    const res = await api<TaskView>(locale, '/scheduled-tasks', {
      method: 'POST',
      body: draftToBody(draft),
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    setSaving(false);
    if (!res.ok)
      return setMessage({ kind: 'error', text: res.problem.errors?.[0]?.message ?? res.problem.title });
    setMessage({
      kind: 'success',
      text: t('created', { next: res.data.nextRunAt ? when(res.data.nextRunAt) : '—' }),
    });
    setDraft({ ...EMPTY, agentId: draft.agentId });
    await reload();
  }

  async function update(id: string, body: Record<string, unknown>) {
    setMessage(null);
    const res = await api<TaskView>(locale, `/scheduled-tasks/${id}`, { method: 'PATCH', body });
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setMessage({ kind: 'success', text: t('updated') });
    await reload();
  }

  async function remove(id: string) {
    if (!window.confirm(t('deleteConfirm'))) return;
    const res = await api(locale, `/scheduled-tasks/${id}`, { method: 'DELETE' });
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setMessage({ kind: 'success', text: t('deleted') });
    await reload();
  }

  function scheduleText(task: TaskView): string {
    if (task.frequency === 'weekly') {
      const days = (task.weekdays ?? []).map((d) => t(`day_${d}`)).join(locale === 'ar' ? '، ' : ', ');
      return t('schedule_weekly', { days, time: task.localTime });
    }
    if (task.frequency === 'monthly')
      return t('schedule_monthly', { day: task.monthDay ?? 1, time: task.localTime });
    return t('schedule_daily', { time: task.localTime });
  }

  return (
    <div>
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      <p className="mt-1 text-slate-700">{t('intro')}</p>

      <form
        {...nonCredentialFormProps}
        className="mt-6 rounded-lg border border-slate-200 bg-white p-4"
        aria-labelledby={`${ids}-new`}
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <h2 id={`${ids}-new`} className="mb-3 text-lg font-semibold">
          {t('newTitle')}
        </h2>
        <TrackingFields
          draft={draft}
          onChange={setDraft}
          agents={agents}
          timeZone={timeZone}
          telegramLinked={telegramLinked}
        />
        <button
          type="submit"
          disabled={saving || !draftReady(draft)}
          className="mt-4 rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-60"
          data-testid="tracking-create"
        >
          {t('create')}
        </button>
      </form>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      <section aria-labelledby={`${ids}-list`} className="mt-8">
        <h2 id={`${ids}-list`} className="text-lg font-semibold">
          {t('listTitle')}{' '}
          <span className="text-sm font-normal text-slate-700">({t('count', { active })})</span>
        </h2>
        {tasks.length === 0 ? <p className="mt-1 text-sm text-slate-700">{t('empty')}</p> : null}
        <ul className="mt-2 space-y-2" data-testid="tracking-list">
          {tasks.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              agent={agentName(task.agentId)}
              schedule={scheduleText(task)}
              when={when}
              onPause={() => void update(task.id, { status: 'paused' })}
              onResume={() => void update(task.id, { status: 'active' })}
              onDelete={() => void remove(task.id)}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}

function TaskItem({
  task,
  agent,
  schedule,
  when,
  onPause,
  onResume,
  onDelete,
}: {
  task: TaskView;
  agent: string;
  schedule: string;
  when: (iso: string) => string;
  onPause: () => void;
  onResume: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale() as Locale;
  const [runs, setRuns] = useState<RunView[] | null>(null);

  async function toggleHistory() {
    if (runs) return setRuns(null);
    const res = await api<{ items: RunView[] }>(locale, `/scheduled-tasks/${task.id}/runs?limit=20`);
    setRuns(res.ok ? res.data.items : []);
  }

  const reason = (code: string | null | undefined) =>
    code ? t('reasonLabel', { reason: REASONS.has(code) ? t(`reason_${code}`) : code }) : '';

  return (
    <li className="rounded-lg border border-slate-200 bg-white p-3 text-sm" data-testid="tracking-item">
      <p className="font-medium" dir="auto">
        {task.topic}
      </p>
      <p className="text-slate-700">
        {agent} · {schedule}
      </p>
      <p className="text-slate-700">
        {task.status === 'active'
          ? task.nextRunAt
            ? t('nextRun', { at: when(task.nextRunAt) })
            : t('status_active')
          : task.pausedReason
            ? t(`pausedBy_${task.pausedReason}`)
            : t('status_paused')}
      </p>
      {task.lastRun ? (
        <p className="text-slate-700">{t('lastRun', { status: t(`run_${task.lastRun.status}`) })}</p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {task.status === 'active' ? (
          <button type="button" onClick={onPause} className="rounded-md border border-slate-300 px-3 py-1">
            {t('pause')}
          </button>
        ) : (
          <button type="button" onClick={onResume} className="rounded-md border border-slate-300 px-3 py-1">
            {t('resume')}
          </button>
        )}
        <button
          type="button"
          onClick={() => void toggleHistory()}
          aria-expanded={runs !== null}
          className="rounded-md border border-slate-300 px-3 py-1"
        >
          {runs ? t('hideHistory') : t('history')}
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="rounded-md border border-red-300 px-3 py-1 text-red-800"
        >
          {t('delete')}
        </button>
      </div>
      {runs ? (
        runs.length === 0 ? (
          <p className="mt-2 text-slate-700">{t('noRuns')}</p>
        ) : (
          <ul className="mt-2 space-y-1" data-testid="tracking-runs">
            {runs.map((r) => (
              <li key={r.id} className="text-slate-800">
                <bdi dir="ltr">{when(r.scheduledFor)}</bdi> · {t(`run_${r.status}`)} ·{' '}
                {t('attempt', { n: r.attempt })}
                {r.status === 'succeeded' ? ` · ${t('newItems', { count: r.newItems ?? 0 })}` : ''}
                {r.status !== 'succeeded' && r.errorCode ? ` · ${reason(r.errorCode)}` : ''}
              </li>
            ))}
          </ul>
        )
      ) : null}
    </li>
  );
}
