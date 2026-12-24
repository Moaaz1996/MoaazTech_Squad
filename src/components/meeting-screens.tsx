'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link, useRouter } from '@/lib/i18n/navigation';

import { useHasCoordinator } from './account-role';
import { api } from './api-client';
import { dateTimeFormat } from './coordinator-types';
import { meetingFailureKey } from './meeting-failure';
import { recorderMimeType } from './voice-input';
import { nonCredentialInputProps } from './form-fields';
import { chipClasses } from './ui/chip';
import { PAGE_TITLE, PageHeader, SECTION_TITLE } from './ui/card';
import { EmptyState } from './ui/empty-state';
import { useToast, useUndo } from './ui/toast';

/** Shapes from openapi.yaml (Meeting, Mom). */
export interface MomView {
  status: 'draft' | 'saved';
  title: string;
  dateTime?: string;
  participants: string[];
  topics: string[];
  decisions: string[];
  actionItems: { text: string; owner: string | null; dueDate: string | null }[];
  openIssues: string[];
  language: 'ar' | 'en';
  savedAt: string | null;
}

export interface MeetingView {
  id: string;
  title: string;
  source: 'recorded' | 'uploaded';
  status: 'recording' | 'uploading' | 'transcribing' | 'summarising' | 'ready' | 'failed';
  startedAt?: string;
  endedAt: string | null;
  durationSeconds: number | null;
  languageHint: 'ar' | 'en' | 'mixed' | 'auto';
  consentConfirmedAt: string;
  keepAudio: boolean;
  audioDeleteAfter: string | null;
  /** Why processing failed (only when `status` is failed; TD-055). */
  failureCode?: string | null;
  chunks?: { seq: number; status: string }[];
  transcript?: string | null;
  summary?: string | null;
  mom?: MomView | null;
}

/** ADR-008: 5-minute chunks. RULE-034: 3 hours, warning 10 minutes before. RULE-071: 300 MB per file. */
export const CHUNK_MS = 5 * 60 * 1000;
export const LIMIT_MS = 3 * 60 * 60 * 1000;
export const WARNING_MS = LIMIT_MS - 10 * 60 * 1000;
export const MAX_UPLOAD_BYTES = 300 * 1024 * 1024;
const AUDIO_ACCEPT = '.mp3,.m4a,.wav,.ogg,.webm,audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm';
const AUDIO_TYPES: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  webm: 'audio/webm',
};

const input =
  'mt-1 block w-full rounded-control border-[1.5px] border-line bg-bg text-ink placeholder:text-mute transition-[border-color] duration-200 hover:border-accent/60 focus:border-accent px-3 py-2';
const primary =
  'rounded-control press bg-brand-gradient-strong px-4 py-2 font-semibold text-on-brand shadow-card hover:shadow-pop disabled:cursor-not-allowed disabled:opacity-60';
const secondary =
  'rounded-control border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-2 disabled:opacity-60';

function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function Consent({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const t = useTranslations('meetings');
  const id = useId();
  return (
    <div className="mt-3 flex items-start gap-2 rounded-control bg-warn-bg p-3 text-sm">
      <input
        {...nonCredentialInputProps}
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-1"
        data-testid="consent"
      />
      <label htmlFor={id}>
        <span className="font-medium">{t('consent')}</span>
        <span className="block text-mute">{t('consentHint')}</span>
      </label>
    </div>
  );
}

function LanguagePick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useTranslations('meetings');
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {t('language')}
      </label>
      <select
        {...nonCredentialInputProps}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={input}
      >
        {(['auto', 'ar', 'en', 'mixed'] as const).map((l) => (
          <option key={l} value={l}>
            {t(`language_${l}`)}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * US-035 recorder: Record stays disabled until consent is ticked (RULE-033, EC-039); audio is cut into
 * 5-minute chunks uploaded at once (an interruption keeps every uploaded chunk, EC-040); pause/resume; a warning
 * at 2:50:00 and an automatic stop at 3:00:00 (RULE-034).
 */
function Recorder() {
  const t = useTranslations('meetings');
  const tv = useTranslations('voice');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = useId();
  const [consent, setConsent] = useState(false);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('auto');
  const [state, setState] = useState<'idle' | 'recording' | 'paused' | 'finishing'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const run = useRef<{
    meetingId: string;
    stream: MediaStream;
    recorder: MediaRecorder | null;
    seq: number;
    segmentMs: number;
    totalMs: number;
    paused: boolean;
    stopping: 'stopped' | 'limit_reached' | null;
    uploads: Promise<void>[];
    timer: ReturnType<typeof setInterval> | null;
    mimeType: string;
  } | null>(null);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (run.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  async function uploadChunk(meetingId: string, seq: number, blob: Blob, ms: number) {
    {
      const slot = await api<{ uploadUrl: string; headers?: Record<string, string> }>(
        locale,
        `/meetings/${meetingId}/chunks/upload-url`,
        {
          method: 'POST',
          body: {
            seq,
            sizeBytes: blob.size,
            durationSeconds: Math.min(Math.max(Math.ceil(ms / 1000), 1), 300),
          },
        },
      );
      if (!slot.ok) throw new Error(slot.problem.code);
      const put = await fetch(slot.data.uploadUrl, { method: 'PUT', headers: slot.data.headers, body: blob });
      if (!put.ok) throw new Error('UPLOAD_FAILED');
      const done = await api(locale, `/meetings/${meetingId}/chunks/${seq}/complete`, { method: 'POST' });
      if (!done.ok) throw new Error(done.problem.code);
    }
  }

  /** One MediaRecorder per chunk, so each chunk is a complete, playable file. */
  function startSegment() {
    const r = run.current;
    if (!r) return;
    const recorder = new MediaRecorder(r.stream, { mimeType: r.mimeType, audioBitsPerSecond: 32_000 });
    const parts: Blob[] = [];
    const seq = r.seq;
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) parts.push(e.data);
    };
    recorder.onstop = () => {
      const current = run.current;
      if (!current) return;
      const blob = new Blob(parts, { type: r.mimeType.split(';')[0] });
      if (blob.size > 0) {
        current.uploads.push(
          uploadChunk(current.meetingId, seq, blob, current.segmentMs).catch(() =>
            setError(t('chunkFailed')),
          ),
        );
      }
      current.segmentMs = 0;
      current.seq += 1;
      if (!current.stopping && current.seq <= 35) startSegment();
      else void finish();
    };
    r.recorder = recorder;
    recorder.start();
  }

  async function finish() {
    const r = run.current;
    if (!r) return;
    setState('finishing');
    if (r.timer) clearInterval(r.timer);
    r.stream.getTracks().forEach((track) => track.stop());
    await Promise.all(r.uploads);
    const res = await api<MeetingView>(locale, `/meetings/${r.meetingId}/finish`, {
      method: 'POST',
      body: { reason: r.stopping ?? 'stopped' },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    run.current = null;
    if (res.ok) router.push(`/meetings/${r.meetingId}`);
    else {
      setError(res.problem.detail ?? res.problem.title);
      setState('idle');
    }
  }

  async function start() {
    setError(null);
    const mimeType = recorderMimeType();
    if (!navigator.mediaDevices?.getUserMedia || !mimeType) {
      setError(tv('error_unsupported'));
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError(tv('error_denied'));
      return;
    }
    const res = await api<{ meeting: MeetingView }>(locale, '/meetings', {
      method: 'POST',
      body: {
        source: 'recorded',
        consentConfirmed: consent,
        languageHint: language,
        ...(title.trim() ? { title: title.trim() } : {}),
      },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (!res.ok) {
      stream.getTracks().forEach((track) => track.stop());
      setError(res.problem.detail ?? res.problem.title);
      return;
    }
    run.current = {
      meetingId: res.data.meeting.id,
      stream,
      recorder: null,
      seq: 0,
      segmentMs: 0,
      totalMs: 0,
      paused: false,
      stopping: null,
      uploads: [],
      timer: null,
      mimeType,
    };
    setElapsed(0);
    setState('recording');
    startSegment();
    let last = Date.now();
    run.current.timer = setInterval(() => {
      const r = run.current;
      const now = Date.now();
      const step = now - last;
      last = now;
      if (!r || r.paused || r.stopping) return;
      r.totalMs += step;
      r.segmentMs += step;
      setElapsed(r.totalMs);
      if (r.totalMs >= LIMIT_MS) stop('limit_reached');
      else if (r.segmentMs >= CHUNK_MS && r.recorder?.state === 'recording') r.recorder.stop();
    }, 250);
  }

  function stop(reason: 'stopped' | 'limit_reached' = 'stopped') {
    const r = run.current;
    if (!r || r.stopping) return;
    r.stopping = reason;
    if (r.recorder && r.recorder.state !== 'inactive') r.recorder.stop();
    else void finish();
  }

  function togglePause() {
    const r = run.current;
    if (!r?.recorder) return;
    if (r.paused) {
      r.recorder.resume();
      r.paused = false;
      setState('recording');
    } else {
      r.recorder.pause();
      r.paused = true;
      setState('paused');
    }
  }

  const active = state !== 'idle';
  return (
    <section
      aria-labelledby={`${ids}-rec`}
      className="rounded-card border border-line bg-surface shadow-card p-4"
    >
      <h2 id={`${ids}-rec`} className={SECTION_TITLE}>
        {t('recordTitle')}
      </h2>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${ids}-title`} className="block text-sm font-medium">
            {t('meetingTitle')}
          </label>
          <input
            {...nonCredentialInputProps}
            id={`${ids}-title`}
            value={title}
            dir="auto"
            maxLength={200}
            disabled={active}
            onChange={(e) => setTitle(e.target.value)}
            className={input}
          />
        </div>
        <LanguagePick value={language} onChange={setLanguage} />
      </div>
      <Consent checked={consent} onChange={setConsent} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!active ? (
          <button
            type="button"
            className={primary}
            disabled={!consent}
            onClick={() => void start()}
            data-testid="record"
          >
            {t('record')}
          </button>
        ) : (
          <>
            <button
              type="button"
              className={secondary}
              onClick={togglePause}
              disabled={state === 'finishing'}
              data-testid="pause"
            >
              {state === 'paused' ? t('resume') : t('pause')}
            </button>
            <button
              type="button"
              className={primary}
              onClick={() => stop()}
              disabled={state === 'finishing'}
              data-testid="stop-recording"
            >
              {state === 'finishing' ? t('finishing') : t('stop')}
            </button>
          </>
        )}
        {active ? (
          <span className="font-mono" aria-live="off" data-testid="recording-time">
            <bdi dir="ltr">{clock(elapsed)}</bdi> / <bdi dir="ltr">3:00:00</bdi>
          </span>
        ) : null}
      </div>
      {!consent && !active ? <p className="mt-2 text-sm text-mute">{t('consentRequired')}</p> : null}
      {elapsed >= WARNING_MS && active ? (
        <p role="alert" className="mt-2 text-sm font-semibold text-warn">
          {t('limitWarning')}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-err">
          {error}
        </p>
      ) : null}
    </section>
  );
}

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
  timeZone,
}: {
  initial: { items: MeetingView[] };
  timeZone: string;
}) {
  const t = useTranslations('meetings');
  const locale = useLocale() as Locale;
  const format = dateTimeFormat(locale, timeZone);
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Recorder />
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
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input
          {...nonCredentialInputProps}
          type="checkbox"
          checked={meeting.keepAudio}
          onChange={(e) => void keepAudio(e.target.checked)}
        />
        {t('keepAudio')}
      </label>
      <p className="text-xs text-mute">
        {meeting.audioDeleteAfter ? (
          <>
            {t('audioDeletedOn')} <bdi>{format.format(new Date(meeting.audioDeleteAfter))}</bdi>
          </>
        ) : (
          t('audioRule')
        )}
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

      {meeting.transcript ? (
        <section className="mt-6" aria-labelledby={`${ids}-transcript`}>
          <h2 id={`${ids}-transcript`} className="text-xl font-semibold">
            {t('transcript')}
          </h2>
          <div
            className="mt-2 space-y-2 rounded-card border border-line bg-surface shadow-card p-4"
            data-testid="transcript"
          >
            {meeting.transcript.split('\n\n').map((p, i) => (
              <p key={i} dir="auto" className="whitespace-pre-wrap break-words">
                {p}
              </p>
            ))}
          </div>
        </section>
      ) : null}

      <button type="button" className={`${secondary} mt-6`} onClick={() => void remove()}>
        {t('delete')}
      </button>
    </>
  );
}
