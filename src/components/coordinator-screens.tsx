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

const input = 'mt-1 block w-full rounded-md border border-slate-300 px-3 py-2';
const primary =
  'rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-60';
const secondary =
  'rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50';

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
  return (
    <section aria-labelledby="today-title">
      <h2 id="today-title" className="text-xl font-semibold">
        {t('todayTitle')} · <bdi dir="ltr">{agenda.date}</bdi>
      </h2>
      {agenda.items.length === 0 ? (
        <p className="mt-3 text-slate-700">{t('todayEmpty')}</p>
      ) : (
        <ol
          className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white"
          data-testid="agenda"
        >
          {agenda.items.map((item) => (
            <li key={`${item.kind}-${item.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <bdi dir="ltr" className="w-28 shrink-0 font-mono text-sm">
                {item.at
                  ? item.overdue
                    ? date.format(new Date(item.at))
                    : time.format(new Date(item.at))
                  : '—'}
              </bdi>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">{t(`kind_${item.kind}`)}</span>
              <bdi className="min-w-0 flex-1 break-words">{item.title}</bdi>
              {item.assignee ? (
                <span className="rounded bg-blue-50 px-2 py-0.5 text-xs" data-testid="agenda-assignee">
                  {t('assigneeShort', { name: item.assignee })}
                </span>
              ) : null}
              {item.overdue ? (
                <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                  {t('overdue')}
                </span>
              ) : null}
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
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const format = dateTimeFormat(locale, timeZone);

  async function reload() {
    const res = await api<Page<ReminderView>>(locale, '/reminders?limit=50');
    if (res.ok) setItems(res.data.items);
  }

  async function interpret() {
    setError(null);
    setMessage(null);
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
      <h2 id="reminders-title" className="text-xl font-semibold">
        {t('remindersTitle')}
      </h2>
      <form
        {...nonCredentialFormProps}
        className="mt-3 rounded-lg border border-slate-200 bg-white p-4"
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
              setMessage(t('reminderSaved'));
              void reload();
            }}
          />
        ) : null}
        {message ? (
          <p role="status" className="mt-2 text-sm text-green-800">
            {message}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mt-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}
      </form>

      {items.length === 0 ? (
        <p className="mt-4 text-slate-700">{t('remindersEmpty')}</p>
      ) : (
        <ul className="mt-4 space-y-2" data-testid="reminder-list">
          {items.map((r) => (
            <li key={r.id} className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="flex flex-wrap items-center gap-2">
                <bdi className="min-w-0 flex-1 break-words font-medium">{r.text}</bdi>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">{t(`status_${r.status}`)}</span>
              </div>
              <p className="mt-1 text-sm text-slate-700">
                <bdi dir="ltr">{format.format(new Date(r.snoozedUntil ?? r.dueAt))}</bdi>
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
    if (res.ok) await reload();
  }

  return (
    <section aria-labelledby="tasks-title">
      <h2 id="tasks-title" className="text-xl font-semibold">
        {t('tasksTitle')}
      </h2>
      <form
        {...nonCredentialFormProps}
        className="mt-3 grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-4"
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
            <p role="alert" className="mt-2 text-sm text-red-800">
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
        <p className="mt-3 text-slate-700">{t('tasksEmpty')}</p>
      ) : (
        <ul className="mt-3 space-y-2" data-testid="task-list">
          {items.map((task) => (
            <li key={task.id} className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="flex flex-wrap items-center gap-2">
                <bdi
                  className={`min-w-0 flex-1 break-words font-medium ${task.status === 'done' ? 'line-through' : ''}`}
                >
                  {task.title}
                </bdi>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">
                  {t(`priority_${task.priority}`)}
                </span>
                {task.assignee ? (
                  <span className="rounded bg-blue-50 px-2 py-0.5 text-xs" data-testid="task-assignee-label">
                    {t('assigneeShort', { name: task.assignee })}
                  </span>
                ) : null}
                {task.overdue ? (
                  <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                    {t('overdue')}
                  </span>
                ) : null}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                {task.dueAt ? <bdi dir="ltr">{format.format(new Date(task.dueAt))}</bdi> : null}
                <label className="sr-only" htmlFor={`${ids}-status-${task.id}`}>
                  {t('taskStatus')}
                </label>
                <select
                  {...nonCredentialInputProps}
                  id={`${ids}-status-${task.id}`}
                  value={task.status}
                  onChange={(e) => void update(task.id, { status: e.target.value })}
                  className="rounded-md border border-slate-300 px-2 py-1"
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
                  className="w-36 rounded-md border border-slate-300 px-2 py-1"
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
  const [message, setMessage] = useState<string | null>(null);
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
      setMessage(t('noteTrashed'));
      await reload();
    }
  }

  return (
    <section aria-labelledby="notes-title">
      <h2 id="notes-title" className="text-xl font-semibold">
        {t('notesTitle')}
      </h2>
      <form
        {...nonCredentialFormProps}
        className="mt-3 rounded-lg border border-slate-200 bg-white p-4"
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
        {voice ? <p className="mt-1 text-xs text-slate-600">{t('voiceCheckHint')}</p> : null}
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
      {message ? (
        <p role="status" className="mt-2 text-sm text-green-800">
          {message}
        </p>
      ) : null}
      {items.length === 0 ? (
        <p className="mt-3 text-slate-700">{t('notesEmpty')}</p>
      ) : (
        <ul className="mt-3 space-y-2" data-testid="note-list">
          {items.map((note) => (
            <li key={note.id} className="rounded-lg border border-slate-200 bg-white p-3">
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
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <bdi dir="ltr">{format.format(new Date(note.createdAt))}</bdi>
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
