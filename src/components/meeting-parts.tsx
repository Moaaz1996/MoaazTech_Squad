'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';

import { nonCredentialInputProps } from './form-fields';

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
  /** RULE-180: the minutes can be prepared again after a failure. */
  canRetryMom?: boolean;
  /** RULE-182: names read from the screen, and why there are none. */
  people?: string[];
  peopleProblem?: 'no_model' | 'none_read' | null;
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
export const AUDIO_ACCEPT = '.mp3,.m4a,.wav,.ogg,.webm,audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm';
export const AUDIO_TYPES: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  webm: 'audio/webm',
};

export const input =
  'mt-1 block w-full rounded-control border-[1.5px] border-line bg-bg text-ink placeholder:text-mute transition-[border-color] duration-200 hover:border-accent/60 focus:border-accent px-3 py-2';
export const primary =
  'rounded-control press bg-brand-gradient-strong px-4 py-2 font-semibold text-on-brand shadow-card hover:shadow-pop disabled:cursor-not-allowed disabled:opacity-60';
export const secondary =
  'rounded-control border border-line bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-2 disabled:opacity-60';

export function clock(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function Consent({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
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

export function LanguagePick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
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
