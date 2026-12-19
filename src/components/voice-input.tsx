'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { accountHeader } from './account-header';
import { nonCredentialInputProps } from './form-fields';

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

export type DictationLanguage = 'ar' | 'en';

/** RULE-083: one choice for all microphone buttons, kept on this device (browser storage). */
export const DICTATION_STORAGE_KEY = 'msq.dictationLanguage';
const DICTATION_EVENT = 'msq:dictation-language';
/** EC-092: when the browser blocks storage the choice still holds for this page visit. */
let memoryChoice: DictationLanguage | null = null;

function isDictationLanguage(value: unknown): value is DictationLanguage {
  return value === 'ar' || value === 'en';
}

function readChoice(): DictationLanguage | null {
  try {
    const stored = window.localStorage.getItem(DICTATION_STORAGE_KEY);
    if (isDictationLanguage(stored)) return stored;
  } catch {
    /* blocked storage: fall through to the in-page choice */
  }
  return memoryChoice;
}

function writeChoice(value: DictationLanguage): void {
  memoryChoice = value;
  try {
    window.localStorage.setItem(DICTATION_STORAGE_KEY, value);
  } catch {
    /* EC-092: not kept on the device; the page keeps it */
  }
  window.dispatchEvent(new Event(DICTATION_EVENT));
}

function subscribeChoice(notify: () => void): () => void {
  window.addEventListener(DICTATION_EVENT, notify);
  window.addEventListener('storage', notify);
  return () => {
    window.removeEventListener(DICTATION_EVENT, notify);
    window.removeEventListener('storage', notify);
  };
}

/** The chosen dictation language; the first time (nothing remembered) it is the app language (RULE-083). */
export function useDictationLanguage(): [DictationLanguage, (value: DictationLanguage) => void] {
  const locale = useLocale() as Locale;
  const stored = useSyncExternalStore(subscribeChoice, readChoice, () => null);
  return [stored ?? (locale === 'ar' ? 'ar' : 'en'), writeChoice];
}

/**
 * Two-option switch «لغة الإملاء» / "Dictation language" before the mic (design-system.md §8.6): a native radio group,
 * one tab stop, arrow keys, each option written in its own language; locked while recording or transcribing.
 */
function DictationSwitch({
  value,
  onChange,
  locked,
}: {
  value: DictationLanguage;
  onChange: (value: DictationLanguage) => void;
  locked: boolean;
}) {
  const t = useTranslations('voice');
  const locale = useLocale() as Locale;
  const name = useId();
  const options: { id: DictationLanguage; full: string; short: string }[] = [
    { id: 'ar', full: 'العربية', short: t('langArShort') },
    { id: 'en', full: 'English', short: t('langEnShort') },
  ];
  // Arabic first on the right in RTL, English first on the left in LTR.
  if (locale !== 'ar') options.reverse();
  return (
    <fieldset
      className="m-0 inline-flex min-w-0 items-center gap-1.5 border-0 p-0"
      disabled={locked}
      data-testid="dictation-language"
    >
      <legend className="sr-only float-start sm:not-sr-only sm:me-1.5 sm:text-xs sm:font-semibold sm:text-mute">
        {t('dictationLabel')}
      </legend>
      <span className="inline-flex min-h-9 items-center rounded-control border border-line bg-surface-2 p-0.5">
        {options.map((option) => (
          <label
            key={option.id}
            title={option.full}
            lang={option.id}
            className="relative inline-flex min-h-8 min-w-8 cursor-pointer items-center justify-center rounded-control px-2 text-sm font-semibold text-mute has-checked:bg-accent-soft has-checked:text-accent-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-1 has-focus-visible:outline-accent has-disabled:cursor-not-allowed has-disabled:opacity-60"
          >
            <input
              {...nonCredentialInputProps}
              type="radio"
              name={name}
              value={option.id}
              checked={value === option.id}
              onChange={() => onChange(option.id)}
              className="peer sr-only"
              aria-label={option.full}
              data-testid={`dictation-${option.id}`}
            />
            <span aria-hidden="true" className="sm:hidden">
              {option.short}
            </span>
            <span aria-hidden="true" className="hidden sm:inline">
              {option.full}
            </span>
          </label>
        ))}
      </span>
    </fieldset>
  );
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
  disabled = false,
}: {
  onText: (text: string) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('voice');
  const locale = useLocale() as Locale;
  const [language, setLanguage] = useDictationLanguage();
  // The language of the clip being recorded: fixed at the start, so what was shown is what is sent (EC-091).
  const clipLanguage = useRef<DictationLanguage>(language);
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
    form.set('languageHint', clipLanguage.current); // RULE-083: ar or en, never auto
    try {
      const res = await fetch('/api/v1/speech/transcriptions', {
        method: 'POST',
        headers: { 'X-Requested-With': 'msq', 'Accept-Language': locale, ...accountHeader() },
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
    clipLanguage.current = language;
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
  const languageName = t(language === 'ar' ? 'langAr' : 'langEn');
  return (
    <span className="inline-flex flex-col">
      <span className="inline-flex flex-wrap items-center gap-2">
        <DictationSwitch value={language} onChange={setLanguage} locked={state !== 'idle'} />
        {state === 'recording' ? (
          <button
            type="button"
            onClick={stop}
            aria-label={t('stopLabel', { clock, language: languageName })}
            className="press inline-flex min-h-9 items-center gap-2 rounded-control border border-err bg-err-bg px-3 py-1.5 text-sm font-semibold text-err"
            data-testid="mic-stop"
          >
            <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-err" />
            {t('stop')} <bdi dir="ltr">{clock}</bdi> / <bdi dir="ltr">5:00</bdi> · {languageName}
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
      </span>
      {error ? (
        <span role="alert" className="mt-1 max-w-xs text-xs text-err" data-testid="mic-error">
          {t(`error_${error}`)}
        </span>
      ) : null}
    </span>
  );
}
