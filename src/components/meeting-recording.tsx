'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { dateTimeFormat } from './coordinator-types';
import { nonCredentialInputProps } from './form-fields';
import { clock, secondary, type MeetingView } from './meeting-parts';
import { LINK } from './ui/field';

/** `MeetingRecording` in openapi.yaml (API-272). */
interface RecordingFile {
  url: string;
  downloadUrl: string;
}
interface Part {
  seq: number;
  startSeconds: number;
  durationSeconds: number;
  text: string | null;
  lines: { startSeconds: number; text: string }[] | null;
  audio: RecordingFile | null;
  video: RecordingFile | null;
}
interface Recording {
  parts: Part[];
  deletedAt: string | null;
  expiresAt: string;
}
type Kind = 'audio' | 'video';

/** One hour of video as one file is about 450 MB in the memory of the browser; longer videos are saved part by part. */
const MAX_JOINED_VIDEO_PARTS = 12;

/** RULE-184: one row for every minute; a part without times (EC-372) is one row. */
const rowsOf = (p: Part): { startSeconds: number; text: string | null }[] =>
  p.lines?.length ? p.lines : [{ startSeconds: p.startSeconds, text: p.text }];

const expired = (r: Recording) => Date.now() > new Date(r.expiresAt).getTime();
const time = (seconds: number) => clock(seconds * 1000);

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** RULE-178: the recording (sound or video) beside its transcript; pressing a time plays from there. */
export function RecordingAndTranscript({
  meeting,
  timeZone,
  onKeep,
}: {
  meeting: MeetingView;
  timeZone: string;
  onKeep: (keep: boolean) => Promise<void>;
}) {
  const t = useTranslations('meetings');
  const locale = useLocale() as Locale;
  const format = dateTimeFormat(locale, timeZone);
  const ids = useId();
  const [recording, setRecording] = useState<Recording | null>(null);
  const [wantsVideo, setWantsVideo] = useState(true);
  const [current, setCurrent] = useState(0);
  /** Parts that could not be loaded although they are in the list (EC-362). */
  const [broken, setBroken] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const play = useRef(false);
  const measuring = useRef(false);
  /** Where in the part the next start begins. */
  const offset = useRef(0);
  /** The start of the row that is heard. */
  const [heard, setHeard] = useState<number | null>(null);

  const load = useCallback(async () => {
    const res = await api<Recording>(locale, `/meetings/${meeting.id}/recording`);
    if (res.ok) setRecording(res.data);
    return res.ok;
  }, [locale, meeting.id]);
  useEffect(() => {
    let live = true;
    void api<Recording>(locale, `/meetings/${meeting.id}/recording`).then((res) => {
      if (live && res.ok) setRecording(res.data);
    });
    return () => {
      live = false;
    };
  }, [locale, meeting.id]);

  const parts = recording?.parts ?? [];
  const hasVideo = parts.some((p) => p.video);
  const kind: Kind = hasVideo && wantsVideo ? 'video' : 'audio';
  const fileOf = (p: Part | undefined): RecordingFile | null =>
    p && !broken.includes(`${p.seq}${kind}`) ? p[kind] : null;
  const available = parts.filter((p) => fileOf(p));
  const index = fileOf(parts[current]) ? current : parts.findIndex((p) => fileOf(p));
  const file = fileOf(parts[index]);

  const label = (p: Part) => `${time(p.startSeconds)}–${time(p.startSeconds + p.durationSeconds)}`;
  /** Plays part `from` (from `seconds` after its start), or the next one that is there, and names those that are not. */
  function playFrom(from: number, seconds = 0, missing = broken) {
    const there = (p: Part) => p[kind] !== null && !missing.includes(`${p.seq}${kind}`);
    const next = parts.findIndex((p, i) => i >= from && there(p));
    const skipped = parts.slice(from, next < 0 ? undefined : next);
    setNotice(skipped.length > 0 ? t('partMissing', { parts: skipped.map(label).join(', ') }) : null);
    if (next < 0) return;
    play.current = true;
    offset.current = next === from ? seconds : 0;
    if (next === index && player.current) {
      if (measuring.current) return; // `seeked` goes on from here
      goToOffset();
      void player.current.play().catch(() => undefined);
    } else setCurrent(next);
  }

  function goToOffset() {
    if (player.current) player.current.currentTime = offset.current;
    offset.current = 0;
  }

  async function failed() {
    const part = parts[index];
    if (!recording || !part) return;
    // The addresses live one hour; a page that was open longer asks for new ones.
    if (expired(recording) && (await load())) return;
    const missing = [...broken, `${part.seq}${kind}`];
    setBroken(missing);
    if (play.current) playFrom(index, 0, missing);
    else setNotice(t('partMissing', { parts: label(part) }));
  }

  /** A browser recording does not say how long it is; jumping to its end makes the browser find out. */
  function measured() {
    const el = player.current;
    if (!el) return;
    if (el.duration === Infinity && !measuring.current) {
      measuring.current = true;
      el.currentTime = 1e10;
      return;
    }
    if (offset.current > 0) goToOffset();
    start();
  }
  function start() {
    if (play.current) void player.current?.play().catch(() => undefined);
  }
  function seeked() {
    if (!measuring.current || !player.current) return;
    measuring.current = false;
    goToOffset();
    start();
  }

  async function downloadAll() {
    setJoining(true);
    setNotice(null);
    try {
      const { joinRecording } = await import('@/lib/audio/join');
      const chosen = available;
      const source = async function* () {
        let startSeconds = 0;
        for (const p of chosen) {
          const res = await fetch(p[kind]?.url ?? '');
          if (!res.ok) throw new Error('DOWNLOAD_FAILED');
          yield { blob: await res.blob(), startSeconds };
          startSeconds += p.durationSeconds;
        }
      };
      const { blob, ext } = await joinRecording(source());
      save(blob, `${meeting.title || 'meeting'}.${ext}`);
    } catch {
      setNotice(t('joinFailed'));
    } finally {
      setJoining(false);
    }
  }

  function heardNow() {
    const part = parts[index];
    if (!part || !player.current || measuring.current) return;
    const now = part.startSeconds + player.current.currentTime;
    setHeard(rowsOf(part).findLast((r) => r.startSeconds <= now)?.startSeconds ?? null);
  }

  const transcript = () =>
    parts.length > 0
      ? parts
          .flatMap(rowsOf)
          .map(
            (r) =>
              `[${time(r.startSeconds)}]\n${r.text === null ? t('notTranscribed') : r.text || t('noSpeechPart')}`,
          )
          .join('\n\n')
      : (meeting.transcript ?? '');
  const media = {
    ref: player,
    src: file?.url,
    controls: true,
    preload: 'metadata',
    onLoadedMetadata: measured,
    onSeeked: seeked,
    onPlay: () => {
      if (!measuring.current) play.current = true;
    },
    onTimeUpdate: heardNow,
    onEnded: () => {
      if (!measuring.current && index + 1 < parts.length) playFrom(index + 1);
      else play.current = false;
    },
    onError: () => void failed(),
    'aria-label': t('player'),
    'data-testid': 'recording-player',
  } as const;

  if (!meeting.transcript && parts.length === 0) return null;
  return (
    <section className="mt-6" aria-labelledby={`${ids}-rec`}>
      <h2 id={`${ids}-rec`} className="text-xl font-semibold">
        {t('recordingAndTranscript')}
      </h2>

      {recording?.deletedAt ? (
        <p className="mt-2 text-sm text-mute" data-testid="recording-deleted">
          {t('recordingDeleted')} <bdi>{format.format(new Date(recording.deletedAt))}</bdi>
        </p>
      ) : (
        <>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              {...nonCredentialInputProps}
              type="checkbox"
              checked={meeting.keepAudio}
              onChange={(e) => void onKeep(e.target.checked)}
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
        </>
      )}

      {hasVideo ? (
        <div className="mt-3 flex gap-2" role="group" aria-label={t('player')}>
          {(['video', 'audio'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={secondary}
              aria-pressed={kind === k}
              onClick={() => {
                play.current = false;
                setWantsVideo(k === 'video');
              }}
            >
              {t(`kind_${k}`)}
            </button>
          ))}
        </div>
      ) : null}
      {file ? (
        <div className="sticky top-2 z-10 mt-3 rounded-card border border-line bg-surface p-3 shadow-card">
          <p className="text-sm text-mute">
            <bdi dir="ltr">{parts[index] ? label(parts[index]) : ''}</bdi>
          </p>
          {/* The transcript below stands for captions. */}
          {kind === 'video' ? (
            // eslint-disable-next-line jsx-a11y/media-has-caption
            <video
              key={`v${index}`}
              {...media}
              playsInline
              className="mt-1 max-h-96 w-full rounded-control bg-surface-2"
            />
          ) : (
            // eslint-disable-next-line jsx-a11y/media-has-caption
            <audio key={`a${index}`} {...media} className="mt-1 w-full" />
          )}
        </div>
      ) : null}
      <p role="status" className="mt-2 text-sm text-warn" data-testid="recording-notice">
        {notice}
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {available.length === 1 ? (
          <a className={secondary} href={available[0]?.[kind]?.downloadUrl} data-testid="download-recording">
            {t('downloadRecording')}
          </a>
        ) : null}
        {available.length > 1 && (kind === 'audio' || available.length <= MAX_JOINED_VIDEO_PARTS) ? (
          <button
            type="button"
            className={secondary}
            disabled={joining}
            onClick={() => void downloadAll()}
            data-testid="download-recording"
          >
            {joining ? t('preparingDownload') : t('downloadRecording')}
          </button>
        ) : null}
        <button
          type="button"
          className={secondary}
          onClick={() =>
            save(
              new Blob([transcript()], { type: 'text/plain;charset=utf-8' }),
              `${meeting.title || 'meeting'}.txt`,
            )
          }
          data-testid="download-transcript"
        >
          {t('downloadTranscript')}
        </button>
      </div>
      {available.length > 1 ? (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer">{t('downloadParts')}</summary>
          <ul className="mt-1 flex flex-wrap gap-3">
            {available.map((p) => (
              <li key={p.seq}>
                <a className={LINK} href={p[kind]?.downloadUrl}>
                  <bdi dir="ltr">{label(p)}</bdi>
                </a>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <div
        className="mt-3 space-y-3 rounded-card border border-line bg-surface p-4 shadow-card"
        data-testid="transcript"
      >
        {parts.length === 0
          ? (meeting.transcript ?? '').split('\n\n').map((p, i) => (
              <p key={i} dir="auto" className="whitespace-pre-wrap break-words">
                {p}
              </p>
            ))
          : parts.flatMap((p, i) =>
              rowsOf(p).map((row) => {
                const now = Boolean(file) && i === index && row.startSeconds === heard;
                return (
                  <div
                    key={`${p.seq}-${row.startSeconds}`}
                    className={`flex items-start gap-3 rounded-control ${now ? 'bg-accent-soft' : ''}`}
                    aria-current={now ? 'true' : undefined}
                  >
                    {fileOf(p) ? (
                      <button
                        type="button"
                        className={secondary}
                        onClick={() => playFrom(i, row.startSeconds - p.startSeconds)}
                        aria-label={t('playFrom', { time: time(row.startSeconds) })}
                        data-testid="play-from"
                      >
                        <bdi dir="ltr">{time(row.startSeconds)}</bdi>
                      </button>
                    ) : (
                      <bdi dir="ltr" className="px-3 py-1.5 text-sm text-mute">
                        {time(row.startSeconds)}
                      </bdi>
                    )}
                    {row.text ? (
                      <p dir="auto" className="min-w-0 flex-1 whitespace-pre-wrap break-words py-1">
                        {row.text}
                      </p>
                    ) : (
                      <p className="min-w-0 flex-1 py-1 text-mute">
                        {t(row.text === '' ? 'noSpeechPart' : 'notTranscribed')}
                      </p>
                    )}
                  </div>
                );
              }),
            )}
      </div>
    </section>
  );
}
