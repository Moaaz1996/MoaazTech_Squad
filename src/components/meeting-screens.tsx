'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link, useRouter } from '@/lib/i18n/navigation';
import type { Rows } from '@/lib/rows';

import { useHasCoordinator } from './account-role';
import { api } from './api-client';
import { dateTimeFormat } from './coordinator-types';
import { meetingFailureKey } from './meeting-failure';
import {
  AUDIO_ACCEPT,
  AUDIO_TYPES,
  clock,
  Consent,
  input,
  LanguagePick,
  LIMIT_MS,
  MAX_UPLOAD_BYTES,
  primary,
  secondary,
  type MeetingView,
  type MomView,
} from './meeting-parts';
import { Recorder, type StorageView } from './meeting-recorder';
import { RecordingAndTranscript } from './meeting-recording';
import { nonCredentialInputProps } from './form-fields';
import { AddressPages } from './ui/address-pages';
import { chipClasses } from './ui/chip';
import { PAGE_TITLE, PageHeader, SECTION_TITLE } from './ui/card';
import { EmptyState } from './ui/empty-state';
import type { PagingView } from './ui/pagination';
import { useToast, useUndo } from './ui/toast';

/** Duration from the file's own metadata, read by the browser before upload (API-083). */
function audioDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = document.createElement('audio');
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => done(null);
    audio.src = url;
  });
}

/** US-038: upload a recording with the same consent; 300 MB and 3-hour limits named (RULE-071, EC-061). */
function Uploader() {
  const t = useTranslations('meetings');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [consent, setConsent] = useState(false);
  const [language, setLanguage] = useState('auto');
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function upload() {
    if (!file) return;
    setError(null);
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const mimeType = AUDIO_TYPES[ext];
    if (!mimeType) return setError(t('typeNotAllowed'));
    if (file.size > MAX_UPLOAD_BYTES) return setError(t('tooLarge'));
    const duration = await audioDuration(file);
    if (duration !== null && duration > LIMIT_MS / 1000) return setError(t('tooLong'));
    const res = await api<{
      meeting: MeetingView;
      upload: { uploadUrl: string; headers?: Record<string, string> } | null;
    }>(locale, '/meetings', {
      method: 'POST',
      body: {
        source: 'uploaded',
        consentConfirmed: consent,
        languageHint: language,
        title: file.name.replace(/\.[^.]+$/, '').slice(0, 200),
        file: { mimeType, sizeBytes: file.size },
      },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (!res.ok || !res.data.upload) {
      setError(res.ok ? t('uploadFailed') : (res.problem.detail ?? res.problem.title));
      return;
    }
    const target = res.data.upload;
    const ok = await new Promise<boolean>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', target.uploadUrl);
      for (const [name, value] of Object.entries(target.headers ?? {})) xhr.setRequestHeader(name, value);
      xhr.upload.onprogress = (e) =>
        e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
      xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
      xhr.onerror = () => resolve(false);
      xhr.send(file);
    });
    if (!ok) {
      setProgress(null);
      return setError(t('uploadFailed'));
    }
    const done = await api<MeetingView>(locale, `/meetings/${res.data.meeting.id}/finish`, {
      method: 'POST',
      body: { reason: 'upload_complete' },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (done.ok) router.push(`/meetings/${res.data.meeting.id}`);
    else setError(done.problem.detail ?? done.problem.title);
  }

  return (
    <section
      aria-labelledby={`${ids}-up`}
      className="rounded-card border border-line bg-surface shadow-card p-4"
    >
      <h2 id={`${ids}-up`} className={SECTION_TITLE}>
        {t('uploadTitle')}
      </h2>
      <p className="mt-1 text-sm text-mute">{t('uploadHint')}</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${ids}-file`} className="block text-sm font-medium">
            {t('file')}
          </label>
          <input
            {...nonCredentialInputProps}
            id={`${ids}-file`}
            type="file"
            accept={AUDIO_ACCEPT}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="mt-1 block w-full text-sm"
            data-testid="meeting-file"
          />
        </div>
        <LanguagePick value={language} onChange={setLanguage} />
      </div>
      <Consent checked={consent} onChange={setConsent} />
      <button
        type="button"
        className={`${primary} mt-3`}
        disabled={!consent || !file || progress !== null}
        onClick={() => void upload()}
        data-testid="upload-meeting"
      >
        {progress !== null ? t('uploading', { percent: progress }) : t('upload')}
      </button>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-err" data-testid="upload-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}

/** US-035..US-038: recorder, upload and the list of meetings. */
export function MeetingsScreen({
  initial,
  rows,
  storage,
  timeZone,
}: {
  initial: { items: MeetingView[]; paging?: PagingView };
  rows: Rows;
  storage: StorageView;
  timeZone: string;
}) {
  const t = useTranslations('meetings');
  const locale = useLocale() as Locale;
  const format = dateTimeFormat(locale, timeZone);
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Recorder storage={storage} />
        <Uploader />
      </div>
      <h2 className="mt-8 text-xl font-semibold">{t('listTitle')}</h2>
      {initial.items.length === 0 ? (
        <EmptyState icon="meetings">{t('empty')}</EmptyState>
      ) : (
        <ul className="mt-2 space-y-2" data-testid="meeting-list">
          {initial.items.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap items-center gap-2 rounded-card border border-line bg-surface shadow-card p-3"
            >
              <Link href={`/meetings/${m.id}`} className="min-w-0 flex-1 break-words font-medium underline">
                <bdi>{m.title || t('untitled')}</bdi>
              </Link>
              <span className={chipClasses('neutral')}>{t(`status_${m.status}`)}</span>
              {m.startedAt ? (
                <bdi className="text-sm text-mute">{format.format(new Date(m.startedAt))}</bdi>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <AddressPages list="meetings" name={t('listTitle')} paging={initial.paging} rows={rows} />
      <p className="mt-3 text-sm text-mute">
        {t.rich('inTrash', {
          trash: (chunks) => (
            <Link href="/trash" className="font-medium text-ink underline" data-testid="meetings-trash">
              {chunks}
            </Link>
          ),
        })}
      </p>
    </>
  );
}

const lines = (list: string[]) => list.join('\n');
const fromLines = (text: string) =>
  text
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

/** US-036 / US-037: transcript, summary, editable MoM draft, tasks from action items, keep audio, Trash. */
export function MeetingDetail({ initial, timeZone }: { initial: MeetingView; timeZone: string }) {
  const t = useTranslations('meetings');
  const hasCoordinator = useHasCoordinator(); // RULE-148: an action item becomes a task of the Coordinator
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [meeting, setMeeting] = useState(initial);
  const [mom, setMom] = useState<MomView | null>(initial.mom ?? null);
  const [selected, setSelected] = useState<number[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const format = dateTimeFormat(locale, timeZone);
  const toast = useToast();
  const undo = useUndo();
  const tu = useTranslations('ui');
  const busy = ['recording', 'uploading', 'transcribing', 'summarising'].includes(meeting.status);

  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(async () => {
      const res = await api<MeetingView>(locale, `/meetings/${meeting.id}`);
      if (res.ok) {
        setMeeting(res.data);
        if (res.data.mom) setMom((current) => current ?? res.data.mom ?? null);
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [busy, locale, meeting.id]);

  async function keepAudio(keep: boolean) {
    const res = await api<MeetingView>(locale, `/meetings/${meeting.id}`, {
      method: 'PATCH',
      body: { keepAudio: keep },
    });
    if (res.ok) setMeeting(res.data);
  }

  /** API-273 (RULE-180): only after the preparation failed; minutes are never made a second time. */
  async function retryMom() {
    setError(null);
    const res = await api<MeetingView>(locale, `/meetings/${meeting.id}/mom/retry`, { method: 'POST' });
    if (res.ok) setMeeting(res.data);
    else setError(res.problem.detail ?? res.problem.title);
  }

  async function saveMom() {
    if (!mom) return;
    setError(null);
    const { savedAt: _saved, ...body } = mom;
    void _saved;
    const res = await api<MomView>(locale, `/meetings/${meeting.id}/mom`, { method: 'PUT', body });
    if (res.ok) {
      setMom(res.data);
      setMessage(t('momSaved'));
    } else setError(res.problem.detail ?? res.problem.title);
  }

  async function createTasks() {
    setError(null);
    const res = await api<{ ids: string[] }>(locale, `/meetings/${meeting.id}/mom/tasks`, {
      method: 'POST',
      body: { actionItemIndexes: selected },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (res.ok) {
      setMessage(t('tasksCreated', { count: res.data.ids.length }));
      setSelected([]);
    } else setError(res.problem.detail ?? res.problem.title);
  }

  async function remove() {
    const id = meeting.id;
    const res = await api(locale, `/meetings/${id}`, { method: 'DELETE' });
    if (!res.ok) return setError(res.problem.title);
    router.push('/meetings');
    // CR-012 (RULE-079): Undo restores the meeting from the Trash (API-107) and shows it in the list again.
    undo({
      text: tu('movedToTrash'),
      onUndo: async () => {
        const back = await api(locale, `/trash/meeting/${id}/restore`, { method: 'POST' });
        toast(back.ok ? tu('restored') : back.problem.title, back.ok ? 'ok' : 'error');
        router.refresh();
      },
    });
  }

  // RULE-182: say why there are no names, and that names of the screen can be wrong or missing.
  const peopleHint = meeting.peopleProblem
    ? (`people_${meeting.peopleProblem}` as const)
    : meeting.people?.length
      ? 'people_check'
      : null;
  const edit = (patch: Partial<MomView>) => setMom((m) => (m ? { ...m, ...patch } : m));
  return (
    <>
      <p>
        <Link href="/meetings" className="text-sm underline">
          {t('back')}
        </Link>
      </p>
      <h1 className={`mt-2 ${PAGE_TITLE}`}>
        <bdi>{meeting.title || t('untitled')}</bdi>
      </h1>
      <p className="mt-1 text-sm text-mute" data-testid="meeting-status">
        {t(`status_${meeting.status}`)}
        {meeting.startedAt ? (
          <>
            {' · '}
            <bdi>{format.format(new Date(meeting.startedAt))}</bdi>
          </>
        ) : null}
        {meeting.durationSeconds ? (
          <>
            {' · '}
            <bdi dir="ltr">{clock(meeting.durationSeconds * 1000)}</bdi>
          </>
        ) : null}
      </p>
      <p className="mt-1 text-xs text-mute">
        {t('consentStored')} <bdi>{format.format(new Date(meeting.consentConfirmedAt))}</bdi>
      </p>
      {busy ? (
        <p role="status" className="mt-4 rounded-control bg-surface-2 p-3 text-sm">
          {t('processing')}
        </p>
      ) : null}
      {meeting.status === 'failed' ? (
        <div role="alert" className="mt-4 rounded-control bg-err-bg p-3 text-sm text-err">
          <p>{t('failed')}</p>
          <p className="mt-1" data-testid="meeting-failure-reason">
            {t('failedReason', {
              reason: t(meetingFailureKey(meeting.failureCode ?? null), {
                code: meeting.failureCode ?? '—',
              }),
            })}
          </p>
          {meeting.canRetryMom ? (
            <button
              type="button"
              className={`${secondary} mt-2 text-ink`}
              onClick={() => void retryMom()}
              data-testid="retry-mom"
            >
              {t('tryAgain')}
            </button>
          ) : null}
        </div>
      ) : null}

      {meeting.summary ? (
        <section className="mt-6" aria-labelledby={`${ids}-summary`}>
          <h2 id={`${ids}-summary`} className="text-xl font-semibold">
            {t('summary')}
          </h2>
          <p dir="auto" className="mt-2 whitespace-pre-wrap" data-testid="meeting-summary">
            {meeting.summary}
          </p>
        </section>
      ) : null}

      {mom ? (
        <section
          className="mt-6 rounded-card border border-line bg-surface shadow-card p-4"
          aria-labelledby={`${ids}-mom`}
          data-testid="mom"
        >
          <h2 id={`${ids}-mom`} className="text-xl font-semibold">
            {t('mom')} <span className={chipClasses('neutral')}>{t(`mom_${mom.status}`)}</span>
          </h2>
          <div dir={mom.language === 'ar' ? 'rtl' : 'ltr'} lang={mom.language} className="mt-3 space-y-3">
            <div>
              <label htmlFor={`${ids}-mt`} className="block text-sm font-medium">
                {t('momTitle')}
              </label>
              <input
                {...nonCredentialInputProps}
                id={`${ids}-mt`}
                value={mom.title}
                maxLength={200}
                onChange={(e) => edit({ title: e.target.value })}
                className={input}
              />
            </div>
            {(['participants', 'topics', 'decisions', 'openIssues'] as const).map((field) => (
              <div key={field}>
                <label htmlFor={`${ids}-${field}`} className="block text-sm font-medium">
                  {t(`mom_${field}`)}
                </label>
                <textarea
                  {...nonCredentialInputProps}
                  id={`${ids}-${field}`}
                  rows={Math.max(2, mom[field].length)}
                  value={lines(mom[field])}
                  onChange={(e) => edit({ [field]: e.target.value.split('\n') })}
                  onBlur={(e) => edit({ [field]: fromLines(e.target.value) })}
                  className={input}
                />
                {field === 'participants' && mom.status === 'draft' && peopleHint ? (
                  <p className="mt-1 text-sm text-mute" data-testid="people-hint">
                    {t(peopleHint)}
                  </p>
                ) : null}
              </div>
            ))}
            <fieldset>
              <legend className="text-sm font-medium">{t('mom_actionItems')}</legend>
              <ul className="mt-1 space-y-2" data-testid="action-items">
                {mom.actionItems.map((item, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
                    <input
                      {...nonCredentialInputProps}
                      type="checkbox"
                      hidden={!hasCoordinator}
                      aria-label={t('selectItem', { n: i + 1 })}
                      checked={selected.includes(i)}
                      onChange={(e) =>
                        setSelected((s) => (e.target.checked ? [...s, i] : s.filter((x) => x !== i)))
                      }
                    />
                    <bdi className="min-w-0 flex-1 break-words">{item.text}</bdi>
                    {item.owner ? (
                      <span className="text-mute">
                        · <bdi>{item.owner}</bdi>
                      </span>
                    ) : null}
                    {item.dueDate ? (
                      <bdi dir="ltr" className="text-mute">
                        {item.dueDate}
                      </bdi>
                    ) : null}
                  </li>
                ))}
              </ul>
            </fieldset>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={primary} onClick={() => void saveMom()} data-testid="save-mom">
              {t('saveMom')}
            </button>
            {hasCoordinator ? (
              <button
                type="button"
                className={secondary}
                disabled={selected.length === 0}
                onClick={() => void createTasks()}
                data-testid="create-tasks"
              >
                {t('createTasks', { count: selected.length })}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {message ? (
        <p role="status" className="mt-3 text-sm text-ok">
          {message}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-err">
          {error}
        </p>
      ) : null}

      {!busy ? <RecordingAndTranscript meeting={meeting} timeZone={timeZone} onKeep={keepAudio} /> : null}

      <button type="button" className={`${secondary} mt-6`} onClick={() => void remove()}>
        {t('delete')}
      </button>
    </>
  );
}
