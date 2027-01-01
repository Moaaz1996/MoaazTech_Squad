'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { useRouter } from '@/lib/i18n/navigation';

import { accountHeader } from './account-header';
import { api } from './api-client';
import { nonCredentialInputProps } from './form-fields';
import {
  AUDIO_BITS_PER_SECOND,
  canRecordOnline,
  CaptureError,
  captureOnline,
  nextPictureAt,
  sameView,
  takeStill,
  VIDEO_BITS_PER_SECOND,
  VIDEO_BYTES_PER_MINUTE,
  videoMimeType,
} from './meeting-capture';
import {
  CHUNK_MS,
  clock,
  Consent,
  input,
  LanguagePick,
  LIMIT_MS,
  primary,
  secondary,
  WARNING_MS,
  type MeetingView,
} from './meeting-parts';
import { SECTION_TITLE } from './ui/card';
import { recorderMimeType } from './voice-input';

/** Storage of the plan; `limitBytes` null: no limit (RULE-179). */
export interface StorageView {
  usedBytes: number;
  limitBytes: number | null;
}
type Place = 'room' | 'online';

/** RULE-176: the server takes at most 48 MB for the video of one part. */
const MAX_VIDEO_BYTES = 48 * 1024 * 1024;
const RULES = [
  'rule_agree',
  'rule_browser',
  'rule_sound',
  'rule_screen',
  'rule_people',
  'rule_open',
  'rule_limits',
] as const;
const never = () => () => undefined;

/** DEF-058: a part that could not be sent because the connection was away for a moment is sent again after these times. */
const SEND_AGAIN_AFTER_MS = [2_000, 8_000, 30_000, 60_000];
/** The server answered and will not take it, also not later. */
class RefusedError extends Error {}
const refusal = (p: { code: string; status: number }) =>
  p.status >= 500 || p.status === 408 || p.status === 429 ? new Error(p.code) : new RefusedError(p.code);

async function persistently<T>(send: () => Promise<T>): Promise<T> {
  for (const wait of SEND_AGAIN_AFTER_MS) {
    try {
      return await send();
    } catch (error) {
      if (error instanceof RefusedError) throw error;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return send();
}

/** One MediaRecorder for one part, so that each part is a complete, playable file. `onData` comes about once a second. */
function capture(stream: MediaStream, options: MediaRecorderOptions, onData?: () => void) {
  const recorder = new MediaRecorder(stream, options);
  const pieces: Blob[] = [];
  const done = new Promise<Blob>((resolve) => {
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) pieces.push(e.data);
      onData?.();
    };
    recorder.onstop = () => resolve(new Blob(pieces, { type: options.mimeType?.split(';')[0] }));
  });
  recorder.start(1_000);
  return { recorder, done };
}

/**
 * US-035 recorder: Record stays disabled until consent is ticked (RULE-033, EC-039); audio is cut into
 * 5-minute chunks uploaded at once (an interruption keeps every uploaded chunk, EC-040); pause/resume; a warning
 * at 2:50:00 and an automatic stop at 3:00:00 (RULE-034). CR-037: also an online meeting in a shared tab, window or screen (RULE-175),
 * with its rules before the start (RULE-177) and its video when ticked (RULE-176).
 */
export function Recorder({ storage }: { storage: StorageView }) {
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
  const [notice, setNotice] = useState<string | null>(null);
  const [place, setPlace] = useState<Place>('room');
  const [video, setVideo] = useState(false);
  const [people, setPeople] = useState<string[]>([]);
  /** Null on the server and in the first paint: not known yet. */
  const supported = useSyncExternalStore<boolean | null>(never, canRecordOnline, () => null);
  const run = useRef<{
    meetingId: string;
    stream: MediaStream;
    /** The picture with the same sound, while video is recorded. */
    picture: MediaStream | null;
    /** RULE-182: the shared picture while names are read from it. */
    screen: MediaStreamTrack | null;
    pictureAt: number;
    lastView: Uint8ClampedArray | null;
    reading: Promise<void> | null;
    close: () => void;
    recorders: MediaRecorder[];
    /** When the time was last counted. */
    last: number;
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

  /** DEF-060: nothing is recorded without the controls on the screen. Another page of the app was opened: everything until then is saved. */
  const starting = useRef(false);
  const here = useRef(true);
  const leave = useEffectEvent(() => stop());
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      leave();
    };
  }, []);

  async function uploadChunk(
    meetingId: string,
    seq: number,
    blob: Blob,
    ms: number,
    kind: 'audio' | 'video' = 'audio',
  ) {
    {
      const slot = await api<{ uploadUrl: string; headers?: Record<string, string> }>(
        locale,
        `/meetings/${meetingId}/chunks/upload-url`,
        {
          method: 'POST',
          body: {
            seq,
            kind,
            sizeBytes: blob.size,
            durationSeconds: Math.min(Math.max(Math.ceil(ms / 1000), 1), 300),
          },
        },
      );
      if (!slot.ok) throw refusal(slot.problem);
      const put = await fetch(slot.data.uploadUrl, { method: 'PUT', headers: slot.data.headers, body: blob });
      if (!put.ok) throw new Error('UPLOAD_FAILED');
      const done = await api(locale, `/meetings/${meetingId}/chunks/${seq}/complete?kind=${kind}`, {
        method: 'POST',
      });
      if (!done.ok) throw refusal(done.problem);
    }
  }

  /** Sound first: the video belongs to a part whose sound is stored. A video that fails never stops the sound (EC-360). */
  async function uploadPart(meetingId: string, seq: number, ms: number, sound: Blob, picture: Blob | null) {
    try {
      await persistently(() => uploadChunk(meetingId, seq, sound, ms));
    } catch {
      setError(t('chunkFailed'));
      return;
    }
    if (!picture || picture.size === 0) return;
    try {
      if (picture.size > MAX_VIDEO_BYTES) throw new Error('FILE_TOO_LARGE');
      await persistently(() => uploadChunk(meetingId, seq, picture, ms, 'video'));
    } catch (cause) {
      const full = (cause as Error).message === 'STORAGE_FULL';
      if (full && run.current) run.current.picture = null;
      setNotice((current) => current ?? t(full ? 'videoStopped' : 'videoPartMissing'));
    }
  }

  function startSegment() {
    const r = run.current;
    if (!r) return;
    const sound = capture(
      r.stream,
      { mimeType: r.mimeType, audioBitsPerSecond: AUDIO_BITS_PER_SECOND },
      tick,
    );
    const picture = r.picture
      ? capture(r.picture, {
          mimeType: videoMimeType(),
          audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
          videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
        })
      : null;
    r.recorders = [sound.recorder, ...(picture ? [picture.recorder] : [])];
    void Promise.all([sound.done, picture?.done ?? null]).then(([heard, seen]) => {
      const current = run.current;
      if (!current) return;
      if (heard.size > 0)
        current.uploads.push(uploadPart(current.meetingId, current.seq, current.segmentMs, heard, seen));
      current.segmentMs = 0;
      current.seq += 1;
      if (!current.stopping && current.seq <= 35) startSegment();
      else void finish();
    });
  }

  /**
   * The clock of the recorder. It also runs when a second of sound arrives, because browsers slow down the timers of a page in the
   * background, and during an online meeting this page is in the background (ADR-051).
   */
  function tick() {
    const r = run.current;
    if (!r) return;
    const now = Date.now();
    const step = now - r.last;
    r.last = now;
    if (r.paused || r.stopping) return;
    r.totalMs += step;
    r.segmentMs += step;
    setElapsed(r.totalMs);
    if (r.screen && !r.reading && r.totalMs >= r.pictureAt) {
      r.pictureAt = nextPictureAt(r.totalMs);
      r.reading = readPeople(r.meetingId, r.screen).finally(() => {
        r.reading = null;
      });
    }
    if (r.totalMs >= LIMIT_MS) stop('limit_reached');
    else if (r.segmentMs >= CHUNK_MS) endSegment();
  }

  /** API-275: a picture of the meeting, from which only the names are kept. Whatever goes wrong here, the recording goes on (EC-367). */
  async function readPeople(meetingId: string, screen: MediaStreamTrack) {
    const still = await takeStill(screen);
    const r = run.current;
    if (!still || !r || (r.lastView && sameView(r.lastView, still.small))) return;
    try {
      const res = await fetch(`/api/v1/meetings/${meetingId}/people`, {
        method: 'POST',
        headers: {
          'X-Requested-With': 'msq',
          'Accept-Language': locale,
          'Content-Type': 'image/jpeg',
          ...accountHeader(),
        },
        body: still.jpeg,
        credentials: 'same-origin',
      });
      if (!res.ok) {
        if (res.status === 409) r.screen = null;
        return;
      }
      const seen = (await res.json()) as { people: string[]; problem: string | null; more: boolean };
      r.lastView = still.small;
      setPeople(seen.people);
      if (!seen.more) r.screen = null;
      if (seen.problem === 'no_model') setNotice((current) => current ?? t('people_no_model'));
    } catch {
      // The next picture is tried later.
    }
  }

  function endSegment() {
    for (const recorder of run.current?.recorders ?? []) if (recorder.state !== 'inactive') recorder.stop();
  }

  async function finish() {
    const r = run.current;
    if (!r) return;
    setState('finishing');
    if (r.timer) clearInterval(r.timer);
    r.close();
    // A picture that is being read gets a few seconds more, so that its names reach the minutes.
    const patience = new Promise((resolve) => setTimeout(resolve, 8_000));
    await Promise.all([...r.uploads, r.reading ? Promise.race([r.reading, patience]) : null]);
    const key = crypto.randomUUID();
    const res = await persistently(async () => {
      const answer = await api<MeetingView>(locale, `/meetings/${r.meetingId}/finish`, {
        method: 'POST',
        body: { reason: r.stopping ?? 'stopped' },
        headers: { 'Idempotency-Key': key },
      });
      if (answer.ok) return answer;
      // CONFLICT: the first try reached the server and is still at work there.
      const { problem } = answer;
      if (problem.code === 'CONFLICT' || !(refusal(problem) instanceof RefusedError))
        throw new Error(problem.code);
      return answer;
    }).catch(() => null);
    run.current = null;
    if (!here.current) return;
    if (res?.ok) router.push(`/meetings/${r.meetingId}`);
    else if (!res) {
      setError(t('finishLater')); // EC-040: the server finishes it
      setState('idle');
    } else {
      setError(res.problem.detail ?? res.problem.title);
      setState('idle');
    }
  }

  /** The microphone, or for an online meeting the shared sound with the microphone. Null: nothing starts, and the page says why. */
  async function open() {
    if (place === 'online') {
      try {
        const online = await captureOnline(video);
        return { ...online, picture: video ? online.picture : null };
      } catch (cause) {
        setError(t(`capture_${cause instanceof CaptureError ? cause.problem : 'cancelled'}`));
        return null;
      }
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      return {
        sound: stream,
        picture: null,
        screen: null,
        onEnd: (listener: () => void) =>
          stream.getTracks().forEach((track) => track.addEventListener('ended', listener)),
        close: () => stream.getTracks().forEach((track) => track.stop()),
      };
    } catch {
      setError(tv('error_denied'));
      return null;
    }
  }

  async function start() {
    if (starting.current) return;
    starting.current = true;
    try {
      await begin();
    } catch {
      setError(t('startFailed'));
    } finally {
      starting.current = false;
    }
  }

  async function begin() {
    setError(null);
    setNotice(null);
    const mimeType = recorderMimeType();
    if (!navigator.mediaDevices?.getUserMedia || !mimeType) {
      setError(tv('error_unsupported'));
      return;
    }
    const source = await open();
    if (!source) return;
    const res = await api<{ meeting: MeetingView }>(locale, '/meetings', {
      method: 'POST',
      body: {
        source: 'recorded',
        consentConfirmed: consent,
        languageHint: language,
        ...(title.trim() ? { title: title.trim() } : {}),
      },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    }).catch((error: unknown) => {
      source.close();
      throw error;
    });
    if (!here.current) {
      source.close();
      return;
    }
    if (!res.ok) {
      source.close();
      setError(res.problem.detail ?? res.problem.title);
      return;
    }
    run.current = {
      meetingId: res.data.meeting.id,
      stream: source.sound,
      picture: source.picture,
      screen: source.screen,
      pictureAt: nextPictureAt(0),
      lastView: null,
      reading: null,
      close: source.close,
      recorders: [],
      last: Date.now(),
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
    setPeople([]);
    setState('recording');
    startSegment();
    run.current.timer = setInterval(tick, 250);
    // EC-358: the meeting tab was closed or "Stop sharing" was pressed: everything until then is saved.
    source.onEnd(() => stop());
  }

  function stop(reason: 'stopped' | 'limit_reached' = 'stopped') {
    const r = run.current;
    if (!r || r.stopping) return;
    r.stopping = reason;
    if (r.recorders.some((x) => x.state !== 'inactive')) endSegment();
    else if (r.recorders.length === 0) void finish();
  }

  function togglePause() {
    const r = run.current;
    if (!r) return;
    r.last = Date.now();
    r.paused = !r.paused;
    for (const recorder of r.recorders) {
      if (r.paused && recorder.state === 'recording') recorder.pause();
      else if (!r.paused && recorder.state === 'paused') recorder.resume();
    }
    setState(r.paused ? 'paused' : 'recording');
  }

  const active = state !== 'idle';
  const online = place === 'online';
  const free = storage.limitBytes === null ? null : Math.max(storage.limitBytes - storage.usedBytes, 0);
  const videoMinutes = free === null ? null : Math.floor(free / VIDEO_BYTES_PER_MINUTE);
  const almostFull = storage.limitBytes !== null && storage.usedBytes > storage.limitBytes * 0.8;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, numberingSystem: 'latn' });
  const gb = (bytes: number) => number.format(bytes / 1024 ** 3);
  return (
    <section
      aria-labelledby={`${ids}-rec`}
      className="rounded-card border border-line bg-surface shadow-card p-4"
    >
      <h2 id={`${ids}-rec`} className={SECTION_TITLE}>
        {t('recordTitle')}
      </h2>
      <fieldset className="mt-2" disabled={active}>
        <legend className="text-sm font-medium">{t('place')}</legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          {(['room', 'online'] as const).map((p) => (
            <label
              key={p}
              className={`flex items-start gap-2 rounded-control border p-3 text-sm ${place === p ? 'border-accent' : 'border-line'}`}
            >
              <input
                {...nonCredentialInputProps}
                type="radio"
                name={`${ids}-place`}
                checked={place === p}
                disabled={p === 'online' && supported === false}
                onChange={() => setPlace(p)}
                className="mt-1"
                data-testid={`place-${p}`}
              />
              <span>
                <span className="font-medium">{t(`place_${p}`)}</span>
                <span className="block text-mute">{t(`place_${p}_hint`)}</span>
              </span>
            </label>
          ))}
        </div>
        {supported === false ? (
          <p className="mt-2 text-sm text-warn" data-testid="online-closed">
            {t('onlineClosed')}
          </p>
        ) : null}
      </fieldset>
      {online ? (
        <div className="mt-3 rounded-control bg-surface-2 p-3 text-sm" data-testid="online-rules">
          <p className="font-medium">{t('rulesTitle')}</p>
          <ul className="mt-1 list-disc space-y-1 ps-5">
            {RULES.map((rule) => (
              <li key={rule}>{t(rule)}</li>
            ))}
          </ul>
          <label className="mt-3 flex items-start gap-2">
            <input
              {...nonCredentialInputProps}
              type="checkbox"
              checked={video}
              disabled={active || videoMinutes === 0}
              onChange={(e) => setVideo(e.target.checked)}
              className="mt-1"
              data-testid="with-video"
            />
            <span>
              <span className="font-medium">{t('withVideo')}</span>
              <span className="block text-mute">{t('withVideoHint')}</span>
            </span>
          </label>
        </div>
      ) : null}
      {almostFull ? (
        <p className="mt-3 text-sm text-warn" data-testid="storage-line">
          {t('storageLine', {
            used: gb(storage.usedBytes),
            limit: gb(storage.limitBytes ?? 0),
            minutes: videoMinutes ?? 0,
          })}
        </p>
      ) : null}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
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
      {active && people.length > 0 ? (
        <p className="mt-2 text-sm text-mute" data-testid="people-found">
          {t('peopleFound')} <bdi>{people.join(locale === 'ar' ? '، ' : ', ')}</bdi>
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-2 text-sm text-warn" data-testid="recorder-notice">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-err" data-testid="recorder-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
