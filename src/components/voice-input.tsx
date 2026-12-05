'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { Icon } from './ui/icons';

/** RULE-010 / EC-025: a voice message stops itself at 5:00. */
export const VOICE_LIMIT_MS = 5 * 60 * 1000;

/** Opus in WebM where the browser supports it (ADR-008, 32 kbit/s), else MP4 audio (Safari). */
export function recorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const type of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

type VoiceState = 'idle' | 'recording' | 'transcribing';
type VoiceError = 'denied' | 'unsupported' | 'notRecognised' | 'tooLong' | 'noConnection' | 'busy' | 'failed';

/**
 * Microphone button (US-018, API-093): records one clip (≤ 5:00, auto-stop), sends it for transcription and
 * hands the transcript to `onText` for the owner to edit. Nothing is sent anywhere else (RULE-010). When the
 * browser blocks the microphone, the owner sees how to allow it and can keep typing (EC-026).
 */
export function MicButton({
  onText,
  languageHint = 'auto',
  disabled = false,
}: {
  onText: (text: string) => void;
  languageHint?: 'ar' | 'en' | 'auto';
  disabled?: boolean;
}) {
  const t = useTranslations('voice');
  const locale = useLocale() as Locale;
  const [state, setState] = useState<VoiceState>('idle');
  const [error, setError] = useState<VoiceError | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
      if (stopTimer.current) clearTimeout(stopTimer.current);
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  async function send(blob: Blob) {
    setState('transcribing');
    const form = new FormData();
    form.set('audio', blob, blob.type.includes('mp4') ? 'voice.m4a' : 'voice.webm');
    form.set('languageHint', languageHint);
    try {
      const res = await fetch('/api/v1/speech/transcriptions', {
        method: 'POST',
        headers: { 'X-Requested-With': 'msq', 'Accept-Language': locale },
        body: form,
        credentials: 'same-origin',
      });
      const json = (await res.json().catch(() => ({}))) as { text?: string; code?: string };
      if (res.ok && json.text) onText(json.text);
      else if (json.code === 'SPEECH_NOT_RECOGNISED') setError('notRecognised');
      else if (json.code === 'VOICE_TOO_LONG' || res.status === 413) setError('tooLong');
      else if (json.code === 'NO_SPEECH_CONNECTION' || json.code === 'TRANSFER_NOTICE_REQUIRED')
        setError('noConnection');
      else if (res.status === 429) setError('busy');
      else setError('failed');
    } catch {
      setError('failed');
    }
    setState('idle');
  }

  async function start() {
    setError(null);
    const mimeType = recorderMimeType();
    if (!navigator.mediaDevices?.getUserMedia || !mimeType) {
      setError('unsupported');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError('denied'); // EC-026
      return;
    }
    const rec = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) parts.push(e.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (timer.current) clearInterval(timer.current);
      if (stopTimer.current) clearTimeout(stopTimer.current);
      void send(new Blob(parts, { type: mimeType.split(';')[0] }));
    };
    recorder.current = rec;
    rec.start();
    setElapsed(0);
    setState('recording');
    const started = Date.now();
    timer.current = setInterval(() => setElapsed(Date.now() - started), 250);
    // EC-025: stop at 5:00 and show the transcript.
    stopTimer.current = setTimeout(() => rec.state === 'recording' && rec.stop(), VOICE_LIMIT_MS);
  }

  function stop() {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }

  const seconds = Math.floor(elapsed / 1000);
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <span className="inline-flex flex-col">
      {state === 'recording' ? (
        <button
          type="button"
          onClick={stop}
          className="press inline-flex min-h-9 items-center gap-2 rounded-control border border-err bg-err-bg px-3 py-1.5 text-sm font-semibold text-err"
          data-testid="mic-stop"
        >
          <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-err" />
          {t('stop')} <bdi dir="ltr">{clock}</bdi> / <bdi dir="ltr">5:00</bdi>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void start()}
          disabled={disabled || state === 'transcribing'}
          title={t('recordHint')}
          className="press inline-flex min-h-9 items-center gap-2 rounded-control border border-line bg-surface px-3 py-1.5 text-sm font-semibold text-ink hover:border-accent disabled:cursor-not-allowed disabled:opacity-60"
          data-testid="mic"
        >
          <Icon name="meetings" size={16} />
          {state === 'transcribing' ? t('transcribing') : t('mic')}
        </button>
      )}
      {error ? (
        <span role="alert" className="mt-1 max-w-xs text-xs text-err" data-testid="mic-error">
          {t(`error_${error}`)}
        </span>
      ) : null}
    </span>
  );
}
