'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { localParts, zonedToUtc } from '@/lib/time/local';

import { api } from './api-client';
import {
  dateTimeFormat,
  timeFormat,
  type AgendaView,
  type NoteView,
  type Page,
  type ReminderView,
  type TaskView,
} from './coordinator-types';
import { ReminderConfirm, type ParsedReminder } from './reminder-confirm';
import { MicButton } from './voice-input';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { buttonClasses } from './ui/button';
import { CARD } from './ui/card';
import { EmptyState } from './ui/empty-state';
import { INPUT, INPUT_SM } from './ui/field';
import { Icon } from './ui/icons';
import { useToast, useUndo } from './ui/toast';
import { chipClasses } from './ui/chip';

const input = `mt-1 ${INPUT}`;
const primary = buttonClasses('primary');
const secondary = buttonClasses('secondary', 'sm');

/** `datetime-local` value (owner's zone) → ISO instant, DST-safe. */
function localInputToIso(value: string, timeZone: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  return zonedToUtc(
    { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]), hour: Number(m[4]), minute: Number(m[5]) },
    timeZone,
  ).toISOString();
}

function isoToLocalInput(iso: string | null, timeZone: string): string {
  if (!iso) return '';
  const p = localParts(new Date(iso), timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** US-034 TC-113: today's tasks (overdue marked) and reminders, by time (API-078). */
export function AgendaScreen({ agenda }: { agenda: AgendaView }) {
  const t = useTranslations('coordinator');
  const locale = useLocale() as Locale;
  const time = timeFormat(locale, agenda.timeZone);
  const date = dateTimeFormat(locale, agenda.timeZone);
  const counts = {
    task: agenda.items.filter((x) => x.kind === 'task').length,
    reminder: agenda.items.filter((x) => x.kind === 'reminder').length,
    overdue: agenda.items.filter((x) => x.overdue).length,
  };
  return (
    <section aria-labelledby="today-title">
      <h2 id="today-title" className="text-[19px] leading-7 font-semibold sm:text-[21px] sm:leading-[30px]">
        {t('todayTitle')} · <bdi dir="ltr">{agenda.date}</bdi>
      </h2>
      <dl className="mt-4 grid grid-cols-3 gap-2 sm:gap-3" data-testid="agenda-stats">
        {(
          [
            ['task', 'statTasks', 'check'],
            ['reminder', 'statReminders', 'clock'],
            ['overdue', 'statOverdue', 'alert'],
          ] as const
        ).map(([key, label, icon]) => (
          <div key={key} className={`${CARD} flex flex-col gap-1 p-3 sm:p-4`}>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-mute sm:text-sm">
              <Icon
                name={icon}
                size={16}
                className={key === 'overdue' && counts.overdue > 0 ? 'text-err' : ''}
              />
              {t(label)}
            </dt>
            <dd className="font-display text-2xl leading-8 font-bold tabular-nums sm:text-[28px]">
              {counts[key]}
            </dd>
          </div>
        ))}
      </dl>
      {agenda.calendarFailed ? (
        <p role="status" className="mt-4 text-sm text-warn" data-testid="agenda-calendar-failed">
          {t('calendarFailed')}
        </p>
      ) : null}
      {agenda.items.length === 0 ? (
        <EmptyState icon="calendar">{t('todayEmpty')}</EmptyState>
      ) : (
        <ol className="mt-4 space-y-2" data-testid="agenda">
          {agenda.items.map((item) => (
            <li
              key={`${item.kind}-${item.id}`}
              className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-card"
            >
              <bdi
                className={`w-24 shrink-0 font-display text-sm font-semibold tabular-nums sm:w-28 ${item.overdue ? 'text-err' : 'text-accent-ink'}`}
              >
                {item.allDay
                  ? t('allDay')
                  : item.at
                    ? item.overdue
                      ? date.format(new Date(item.at))
                      : time.format(new Date(item.at))
                    : '—'}
              </bdi>
              <bdi className="min-w-0 flex-1 font-medium break-words">{item.title}</bdi>
              <span className={chipClasses(item.kind === 'task' ? 'accent' : 'info')}>
                {t(`kind_${item.kind}`)}
              </span>
              {item.assignee ? (
                <span className={chipClasses('neutral')} data-testid="agenda-assignee">
                  {t('assigneeShort', { name: item.assignee })}
                </span>
              ) : null}
              {item.overdue ? <span className={chipClasses('err')}>{t('overdue')}</span> : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** US-033: natural-language reminders with a confirmation card; Done, snooze and cancel (API-068..073). */
export function RemindersScreen({ initial, timeZone }: { initial: Page<ReminderView>; timeZone: string }) {
  const t = useTranslations('coordinator');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [items, setItems] = useState(initial.items);
  const [text, setText] = useState('');
  const [parsed, setParsed] = useState<ParsedReminder | null>(null);
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const format = dateTimeFormat(locale, timeZone);

  async function reload() {
    const res = await api<Page<ReminderView>>(locale, '/reminders?limit=50');
    if (res.ok) setItems(res.data.items);
  }

  async function interpret() {
    setError(null);
    if (!text.trim()) return;
    const res = await api<ParsedReminder>(locale, '/reminders/parse', { method: 'POST', body: { text } });
    if (res.ok) setParsed(res.data);
    else setError(res.problem.detail ?? res.problem.title);
  }

  async function act(id: string, body: { action: 'done' | 'snooze'; snooze?: string }) {
    const res = await api<ReminderView>(locale, `/reminders/${id}/actions`, { method: 'POST', body });
    if (res.ok) await reload();
    else setError(res.problem.detail ?? res.problem.title);
  }

  async function cancel(id: string) {
    const res = await api(locale, `/reminders/${id}`, { method: 'DELETE' });
    if (res.ok) await reload();
  }

  return (
    <section aria-labelledby="reminders-title">
      <h2
        id="reminders-title"
        className="text-[19px] leading-7 font-semibold sm:text-[21px] sm:leading-[30px]"
      >
        {t('remindersTitle')}
      </h2>
      <form
        {...nonCredentialFormProps}
        className={`${CARD} mt-3 p-4 sm:p-5`}
        onSubmit={(e) => {
          e.preventDefault();
          void interpret();
        }}
      >
        <label htmlFor={`${ids}-nl`} className="block text-sm font-medium">
          {t('reminderInput')}
        </label>
        <input
          {...nonCredentialInputProps}
          id={`${ids}-nl`}
          value={text}
          dir="auto"
          maxLength={500}
          placeholder={t('reminderPlaceholder')}
          onChange={(e) => setText(e.target.value)}
          className={input}
          data-testid="reminder-input"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="submit" className={primary}>
            {t('reminderCheck')}
          </button>
          <MicButton onText={(s) => setText((c) => (c ? `${c} ${s}` : s))} />
        </div>
        {parsed ? (
          <ReminderConfirm
            parsed={parsed}
            timeZone={timeZone}
            onCancel={() => setParsed(null)}
            onSaved={() => {
              setParsed(null);
              setText('');
              toast(t('reminderSaved'));
              void reload();
            }}
          />
        ) : null}
        {error ? (
          <p role="alert" className="mt-2 text-sm text-err">
            {error}
          </p>
        ) : null}
      </form>

      {items.length === 0 ? (
        <EmptyState icon="clock">{t('remindersEmpty')}</EmptyState>
      ) : (
        <ul className="mt-4 space-y-2" data-testid="reminder-list">
          {items.map((r) => (
            <li
              key={r.id}
              className="rounded-card border border-line bg-surface p-4 shadow-card transition-colors duration-200 hover:border-accent/50"
            >
              <div className="flex flex-wrap items-center gap-2">
                <bdi className="min-w-0 flex-1 break-words font-medium">{r.text}</bdi>
                <span className={chipClasses('neutral')}>{t(`status_${r.status}`)}</span>
              </div>
              <p className="mt-1 text-sm text-mute">
                <bdi>{format.format(new Date(r.snoozedUntil ?? r.dueAt))}</bdi>
                {r.snoozedUntil ? ` · ${t('snoozed')}` : null}
              </p>
              {r.status === 'scheduled' || r.status === 'delivered' ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={secondary}
                    onClick={() => void act(r.id, { action: 'done' })}
                  >
                    {t('markDone')}
                  </button>
                  {r.status === 'delivered'
                    ? (['10m', '1h', 'tomorrow_0900'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          className={secondary}
                          onClick={() => void act(r.id, { action: 'snooze', snooze: s })}
                        >
                          {t(`snooze_${s}`)}
                        </button>
                      ))
                    : null}
                  <button type="button" className={secondary} onClick={() => void cancel(r.id)}>
                    {t('cancelReminder')}
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** US-034: tasks with RULE-037 defaults, status, priority, overdue marking and the Trash (API-074..077). */
export function TasksScreen({ initial, timeZone }: { initial: Page<TaskView>; timeZone: string }) {
  const t = useTranslations('coordinator');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [items, setItems] = useState(initial.items);
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [priority, setPriority] = useState<TaskView['priority']>('medium');
  const [assignee, setAssignee] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const format = dateTimeFormat(locale, timeZone);
  const toast = useToast();
  const undo = useUndo();
  const tu = useTranslations('ui');

  async function reload(overdue = overdueOnly) {
    const res = await api<Page<TaskView>>(locale, `/tasks?limit=100${overdue ? '&overdue=true' : ''}`);
    if (res.ok) setItems(res.data.items);
  }

  async function add() {
    setError(null);
    if (!title.trim()) {
      setError(t('titleRequired')); // RULE-037
      return;
    }
    const dueAt = due ? localInputToIso(due, timeZone) : null;
    const res = await api<TaskView>(locale, '/tasks', {
      method: 'POST',
      body: {
        title: title.trim(),
        priority,
        ...(dueAt ? { dueAt } : {}),
        ...(assignee.trim() ? { assignee: assignee.trim() } : {}),
      },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (!res.ok) {
      setError(res.problem.detail ?? res.problem.title);
      return;
    }
    setTitle('');
    setDue('');
    setPriority('medium');
    setAssignee('');
    await reload();
  }

  async function update(id: string, body: Record<string, unknown>) {
    const res = await api<TaskView>(locale, `/tasks/${id}`, { method: 'PATCH', body });
    if (res.ok) await reload();
  }

  async function remove(id: string) {
    const res = await api(locale, `/tasks/${id}`, { method: 'DELETE' });
    if (!res.ok) return setError(res.problem.title);
    await reload();
    // CR-012 (RULE-079): Undo restores the task from the Trash (API-107).
    undo({
      text: tu('movedToTrash'),
      focusId: 'tasks-title',
      onUndo: async () => {
        const back = await api(locale, `/trash/task/${id}/restore`, { method: 'POST' });
        if (back.ok) toast(tu('restored'));
        else setError(back.problem.title);
        await reload();
      },
    });
  }

  return (
    <section aria-labelledby="tasks-title">
      <h2 id="tasks-title" className="text-[19px] leading-7 font-semibold sm:text-[21px] sm:leading-[30px]">
        {t('tasksTitle')}
      </h2>
      <form
        {...nonCredentialFormProps}
        className={`${CARD} mt-3 grid gap-3 p-4 sm:grid-cols-4 sm:p-5`}
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
        noValidate
      >
        <div className="sm:col-span-2">
          <label htmlFor={`${ids}-title`} className="block text-sm font-medium">
            {t('taskTitle')}
          </label>
          <input
            {...nonCredentialInputProps}
            id={`${ids}-title`}
            value={title}
            dir="auto"
            maxLength={300}
            onChange={(e) => setTitle(e.target.value)}
            className={input}
            data-testid="task-title"
          />
        </div>
        <div>
          <label htmlFor={`${ids}-due`} className="block text-sm font-medium">
            {t('taskDue')}
          </label>
          <input
            {...nonCredentialInputProps}
            id={`${ids}-due`}
            type="datetime-local"
            value={due}
            onChange={(e) => setDue(e.target.value)}
            className={input}
            data-testid="task-due"
          />
        </div>
        <div>
          <label htmlFor={`${ids}-priority`} className="block text-sm font-medium">
            {t('taskPriority')}
          </label>
          <select
            {...nonCredentialInputProps}
            id={`${ids}-priority`}
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskView['priority'])}
            className={input}
          >
            {(['high', 'medium', 'low'] as const).map((p) => (
              <option key={p} value={p}>
                {t(`priority_${p}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`${ids}-assignee`} className="block text-sm font-medium">
            {t('taskAssignee')}
          </label>
          <input
            {...nonCredentialInputProps}
            id={`${ids}-assignee`}
            value={assignee}
            dir="auto"
            maxLength={200}
            onChange={(e) => setAssignee(e.target.value)}
            className={input}
            data-testid="task-assignee"
          />
        </div>
        <div className="sm:col-span-4">
          <button type="submit" className={primary} data-testid="task-add">
            {t('taskAdd')}
          </button>
          {error ? (
            <p role="alert" className="mt-2 text-sm text-err">
              {error}
            </p>
          ) : null}
        </div>
      </form>
      <label className="mt-4 flex items-center gap-2 text-sm">
        <input
          {...nonCredentialInputProps}
          type="checkbox"
          checked={overdueOnly}
          onChange={(e) => {
            setOverdueOnly(e.target.checked);
            void reload(e.target.checked);
          }}
        />
        {t('overdueOnly')}
      </label>
      {items.length === 0 ? (
        <EmptyState icon="check">{t('tasksEmpty')}</EmptyState>
      ) : (
        <ul className="mt-3 space-y-2" data-testid="task-list">
          {items.map((task) => (
            <li
              key={task.id}
              className="rounded-card border border-line bg-surface p-4 shadow-card transition-colors duration-200 hover:border-accent/50"
            >
              <div className="flex flex-wrap items-center gap-2">
                <bdi
                  className={`min-w-0 flex-1 break-words font-medium ${task.status === 'done' ? 'line-through' : ''}`}
                >
                  {task.title}
                </bdi>
                <span className={chipClasses('neutral')}>{t(`priority_${task.priority}`)}</span>
                {task.assignee ? (
                  <span className={chipClasses('info')} data-testid="task-assignee-label">
                    {t('assigneeShort', { name: task.assignee })}
                  </span>
                ) : null}
                {task.overdue ? <span className={chipClasses('err')}>{t('overdue')}</span> : null}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                {task.dueAt ? <bdi>{format.format(new Date(task.dueAt))}</bdi> : null}
                <label className="sr-only" htmlFor={`${ids}-status-${task.id}`}>
                  {t('taskStatus')}
                </label>
                <select
                  {...nonCredentialInputProps}
                  id={`${ids}-status-${task.id}`}
                  value={task.status}
                  onChange={(e) => void update(task.id, { status: e.target.value })}
                  className={INPUT_SM}
                >
                  {(['todo', 'in_progress', 'done'] as const).map((s) => (
                    <option key={s} value={s}>
                      {t(`taskStatus_${s}`)}
                    </option>
                  ))}
                </select>
                <label className="sr-only" htmlFor={`${ids}-assignee-${task.id}`}>
                  {t('taskAssignee')}
                </label>
                <input
                  {...nonCredentialInputProps}
                  id={`${ids}-assignee-${task.id}`}
                  key={`${task.id}-${task.assignee ?? ''}`}
                  defaultValue={task.assignee ?? ''}
                  placeholder={t('taskAssignee')}
                  dir="auto"
                  maxLength={200}
                  className={`w-36 ${INPUT_SM}`}
                  data-testid="task-assignee-edit"
                  onBlur={(e) => {
                    const value = e.target.value.trim();
                    if (value !== (task.assignee ?? '')) void update(task.id, { assignee: value || null });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                />
                <button type="button" className={secondary} onClick={() => void remove(task.id)}>
                  {t('delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** US-032: notes typed or dictated (confirmed transcript), search, edit, Trash (API-079..082). */
export function NotesScreen({ initial, timeZone }: { initial: Page<NoteView>; timeZone: string }) {
  const t = useTranslations('coordinator');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [items, setItems] = useState(initial.items);
  const [body, setBody] = useState('');
  const [voice, setVoice] = useState(false);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const toast = useToast();
  const undo = useUndo();
  const tu = useTranslations('ui');
  const format = dateTimeFormat(locale, timeZone);

  async function reload(q = query) {
    const res = await api<Page<NoteView>>(locale, `/notes?limit=50${q ? `&q=${encodeURIComponent(q)}` : ''}`);
    if (res.ok) setItems(res.data.items);
  }

  async function add() {
    if (!body.trim() || saving) return;
    setSaving(true);
    const res = await api<NoteView>(locale, '/notes', {
      method: 'POST',
      body: { body, createdVia: voice ? 'voice' : 'web' },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (res.ok) {
      setBody('');
      setVoice(false);
      await reload();
    }
    setSaving(false);
  }

  async function save() {
    if (!editing || !editing.body.trim()) return;
    const res = await api<NoteView>(locale, `/notes/${editing.id}`, {
      method: 'PATCH',
      body: { body: editing.body },
    });
    if (res.ok) {
      setEditing(null);
      await reload();
    }
  }

  async function remove(id: string) {
    const res = await api(locale, `/notes/${id}`, { method: 'DELETE' });
    if (res.ok) {
      await reload();
      // CR-012 (RULE-079): Undo restores the note from the Trash (API-107).
      undo({
        text: t('noteTrashed'),
        focusId: 'notes-title',
        onUndo: async () => {
          const back = await api(locale, `/trash/note/${id}/restore`, { method: 'POST' });
          toast(back.ok ? tu('restored') : back.problem.title, back.ok ? 'ok' : 'error');
          await reload();
        },
      });
    }
  }

  return (
    <section aria-labelledby="notes-title">
      <h2 id="notes-title" className="text-[19px] leading-7 font-semibold sm:text-[21px] sm:leading-[30px]">
        {t('notesTitle')}
      </h2>
      <form
        {...nonCredentialFormProps}
        className={`${CARD} mt-3 p-4 sm:p-5`}
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <label htmlFor={`${ids}-body`} className="block text-sm font-medium">
          {t('noteNew')}
        </label>
        <textarea
          {...nonCredentialInputProps}
          id={`${ids}-body`}
          value={body}
          dir="auto"
          rows={3}
          maxLength={20_000}
          onChange={(e) => setBody(e.target.value)}
          className={input}
          data-testid="note-body"
        />
        {voice ? <p className="mt-1 text-xs text-mute">{t('voiceCheckHint')}</p> : null}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="submit" className={primary} disabled={saving} data-testid="note-add">
            {t('noteAdd')}
          </button>
          <MicButton
            onText={(s) => {
              setBody((c) => (c ? `${c} ${s}` : s));
              setVoice(true);
            }}
          />
        </div>
      </form>
      <form
        {...nonCredentialFormProps}
        role="search"
        className="mt-4 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void reload();
        }}
      >
        <div className="min-w-0 flex-1">
          <label htmlFor={`${ids}-q`} className="block text-sm font-medium">
            {t('noteSearch')}
          </label>
          <input
            {...nonCredentialInputProps}
            id={`${ids}-q`}
            type="search"
            value={query}
            dir="auto"
            maxLength={200}
            onChange={(e) => setQuery(e.target.value)}
            className={input}
            data-testid="note-search"
          />
        </div>
        <button type="submit" className={secondary}>
          {t('search')}
        </button>
      </form>
      {items.length === 0 ? (
        <EmptyState icon="edit">{t('notesEmpty')}</EmptyState>
      ) : (
        <ul className="mt-3 space-y-2" data-testid="note-list">
          {items.map((note) => (
            <li
              key={note.id}
              className="rounded-card border border-line bg-surface p-4 shadow-card transition-colors duration-200 hover:border-accent/50"
            >
              {editing?.id === note.id ? (
                <>
                  <label htmlFor={`${ids}-edit`} className="sr-only">
                    {t('noteEdit')}
                  </label>
                  <textarea
                    {...nonCredentialInputProps}
                    id={`${ids}-edit`}
                    value={editing.body}
                    dir="auto"
                    rows={3}
                    onChange={(e) => setEditing({ id: note.id, body: e.target.value })}
                    className={input}
                  />
                  <div className="mt-2 flex gap-2">
                    <button type="button" className={secondary} onClick={() => void save()}>
                      {t('save')}
                    </button>
                    <button type="button" className={secondary} onClick={() => setEditing(null)}>
                      {t('cancel')}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p dir="auto" className="whitespace-pre-wrap break-words">
                    {note.body}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-mute">
                    <bdi>{format.format(new Date(note.createdAt))}</bdi>
                    <span>· {t(`via_${note.createdVia}`)}</span>
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => setEditing({ id: note.id, body: note.body })}
                    >
                      {t('noteEdit')}
                    </button>
                    <button type="button" className={secondary} onClick={() => void remove(note.id)}>
                      {t('delete')}
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export { isoToLocalInput, localInputToIso };
