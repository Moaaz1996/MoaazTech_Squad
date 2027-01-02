'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import type { Rows } from '@/lib/rows';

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
import { buttonClasses } from './ui/button';
import { CARD, PageHeader, SECTION_TITLE } from './ui/card';
import { useConfirm } from './ui/dialog';
import { EmptyState } from './ui/empty-state';
import { Pagination, type PagingView } from './ui/pagination';
import { useFormMessage, usePendingDeletes, useUndo } from './ui/toast';
import { usePages } from './ui/use-pages';
import { useRows } from './ui/use-rows';

/** API ScheduledTask and TaskRun (openapi.yaml). */
export interface TaskView {
  id: string;
  agentId: string;
  topic: string;
  frequency: 'daily' | 'weekly' | 'monthly';
  localTime: string;
  weekdays?: number[];
  monthDay?: number | null;
  channels: ('in_app' | 'email' | 'telegram' | 'teams')[];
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
  'TOKEN_LIMIT_REACHED',
  'PLATFORM_SEARCH_LIMIT_REACHED',
  'WEB_UNAVAILABLE',
  'WEB_NOT_CONFIGURED',
  'WEB_SEARCH_OFF',
  'INTERNAL_ERROR',
  'MISSED',
  'ACCOUNT_PAUSED',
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
  teams: false,
};

/**
 * Scheduled tracking (US-028..US-031): create a task for an agent (RULE-026: as many active ones as the plan allows, monthly days 1–28),
 * see its next run in the owner's time zone (RULE-027), pause, resume, delete, and the run history with
 * retries, skipped runs and failure reasons (RULE-028).
 */
export function TrackingScreen({
  initial,
  rows,
  runRows,
  agents,
  timeZone,
  telegramLinked,
  teamsLinked,
  maxActive,
}: {
  initial: TaskView[];
  /** How many tasks, and how many runs of a task, a page shows. */
  rows: Rows;
  runRows: Rows;
  agents: TrackingAgent[];
  timeZone: string;
  telegramLinked: boolean;
  teamsLinked: boolean;
  maxActive: number;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [allTasks, setTasks] = useState(initial);
  const pending = usePendingDeletes();
  const undo = useUndo();
  // CR-012 (ADR-021): a task whose delete can still be undone is hidden at once.
  const tasks = allTasks.filter((x) => !pending.has(pendingKey(x.id)));
  const [shown, pages] = usePages('tracking', t('listTitle'), tasks, rows);
  const [draft, setDraft] = useState<TrackingDraft>(EMPTY);
  const [message, setMessage] = useFormMessage<NonNullable<Msg>>();
  const [confirmAction, confirmElement] = useConfirm();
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
    const ok = await confirmAction({
      title: t('delete'),
      description: t('deleteConfirm'),
      confirmLabel: t('delete'),
    });
    if (!ok) return;
    setMessage(null);
    // CR-012 (RULE-079, ADR-021): the task is hidden at once; API-066 is sent only when the Undo toast closes
    // (or at once with keep-alive when the page is left). Undo sends nothing; a failed send deletes nothing.
    undo({
      text: t('deleted'),
      pendingKey: pendingKey(id),
      onUndo: () => undefined,
      commit: async (keepalive) => {
        const res = await api(locale, `/scheduled-tasks/${id}`, { method: 'DELETE', keepalive });
        if (res.ok || res.status === 404) {
          if (!keepalive) await reload();
          return true;
        }
        return res.problem.title;
      },
    });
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
      <PageHeader title={t('title')} subtitle={t('intro', { max: maxActive })} />

      <form
        {...nonCredentialFormProps}
        className={`${CARD} p-4 sm:p-5`}
        aria-labelledby={`${ids}-new`}
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <h2 id={`${ids}-new`} className={`mb-3 ${SECTION_TITLE}`}>
          {t('newTitle')}
        </h2>
        <TrackingFields
          draft={draft}
          onChange={setDraft}
          agents={agents}
          timeZone={timeZone}
          telegramLinked={telegramLinked}
          teamsLinked={teamsLinked}
        />
        <button
          type="submit"
          disabled={saving || !draftReady(draft)}
          className={`mt-4 disabled:opacity-60 ${buttonClasses('primary')}`}
          data-testid="tracking-create"
        >
          {t('create')}
        </button>
      </form>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      <section aria-labelledby={`${ids}-list`} className="mt-8">
        <h2 id={`${ids}-list`} className={SECTION_TITLE}>
          {t('listTitle')}{' '}
          <span className="text-sm font-normal text-mute">({t('count', { active, max: maxActive })})</span>
        </h2>
        {tasks.length === 0 ? <EmptyState icon="clock">{t('empty')}</EmptyState> : null}
        <ul className="mt-2 space-y-2" data-testid="tracking-list">
          {shown.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              runRows={runRows}
              agent={agentName(task.agentId)}
              schedule={scheduleText(task)}
              when={when}
              onPause={() => void update(task.id, { status: 'paused' })}
              onResume={() => void update(task.id, { status: 'active' })}
              onDelete={() => void remove(task.id)}
            />
          ))}
        </ul>
        {pages}
      </section>
      {confirmElement}
    </div>
  );
}

function TaskItem({
  task,
  runRows,
  agent,
  schedule,
  when,
  onPause,
  onResume,
  onDelete,
}: {
  task: TaskView;
  runRows: Rows;
  agent: string;
  schedule: string;
  when: (iso: string) => string;
  onPause: () => void;
  onResume: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('tracking');
  const locale = useLocale() as Locale;
  const ui = useTranslations('ui');
  const [history, setHistory] = useState<{ items: RunView[]; paging: PagingView | null } | null>(null);
  const [rows, setRows] = useRows('tracking-runs', runRows);
  const [busy, setBusy] = useState(false);
  const runs = history?.items ?? null;

  async function load(page: number, limit = rows) {
    setBusy(true);
    const res = await api<{ items: RunView[]; paging: PagingView }>(
      locale,
      `/scheduled-tasks/${task.id}/runs?page=${page}&limit=${limit}`,
    );
    setBusy(false);
    setHistory((before) => (res.ok ? res.data : (before ?? { items: [], paging: null })));
  }
  const toggleHistory = () => (history ? setHistory(null) : void load(1));

  const reason = (code: string | null | undefined) =>
    code ? t('reasonLabel', { reason: REASONS.has(code) ? t(`reason_${code}`) : code }) : '';

  return (
    <li
      className="rounded-card border border-line bg-surface shadow-card p-3 text-sm"
      data-testid="tracking-item"
    >
      <p className="font-medium" dir="auto">
        {task.topic}
      </p>
      <p className="text-mute">
        {agent} · {schedule}
      </p>
      <p className="text-mute">
        {task.status === 'active'
          ? task.nextRunAt
            ? t('nextRun', { at: when(task.nextRunAt) })
            : t('status_active')
          : task.pausedReason
            ? t(`pausedBy_${task.pausedReason}`)
            : t('status_paused')}
      </p>
      {task.lastRun ? (
        <p className="text-mute">{t('lastRun', { status: t(`run_${task.lastRun.status}`) })}</p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {task.status === 'active' ? (
          <button type="button" onClick={onPause} className={buttonClasses('secondary', 'xs')}>
            {t('pause')}
          </button>
        ) : (
          <button type="button" onClick={onResume} className={buttonClasses('secondary', 'xs')}>
            {t('resume')}
          </button>
        )}
        <button
          type="button"
          onClick={toggleHistory}
          aria-expanded={runs !== null}
          className={buttonClasses('secondary', 'xs')}
        >
          {runs ? t('hideHistory') : t('history')}
        </button>
        <button type="button" onClick={onDelete} className={buttonClasses('danger', 'xs')}>
          {t('delete')}
        </button>
      </div>
      {runs ? (
        runs.length === 0 ? (
          <p className="mt-2 text-mute">{t('noRuns')}</p>
        ) : (
          <ul className="mt-2 space-y-1" data-testid="tracking-runs">
            {runs.map((r) => (
              <li key={r.id} className="text-ink">
                <bdi>{when(r.scheduledFor)}</bdi> · {t(`run_${r.status}`)} · {t('attempt', { n: r.attempt })}
                {r.status === 'succeeded' ? ` · ${t('newItems', { count: r.newItems ?? 0 })}` : ''}
                {r.status !== 'succeeded' && r.errorCode ? ` · ${reason(r.errorCode)}` : ''}
              </li>
            ))}
          </ul>
        )
      ) : null}
      {history ? (
        <Pagination
          paging={history.paging}
          label={ui('pagesOf', { list: t('history') })}
          busy={busy}
          onPage={(page) => void load(page)}
          rows={rows}
          onRows={(next, page) => {
            setRows(next);
            void load(page, next);
          }}
        />
      ) : null}
    </li>
  );
}

/** CR-012: the key of a tracking task hidden while its delete is pending. */
function pendingKey(id: string): string {
  return `scheduled-task:${id}`;
}
