'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { parseTrackingRequest, type TrackingRequest } from '@/lib/tracking-request';

import { MAX_MESSAGE_CHARS, mentionAtCaret, mentionOptions, type ChatAgent } from './chat-types';
import { api } from './api-client';
import { FileStatus } from './file-status';
import { ACCEPT, MAX_FILES, precheck, uploadFile, type DocumentView } from './file-upload';
import { isReminderRequest, ReminderConfirm, type ParsedReminder } from './reminder-confirm';
import { TrackingConfirm } from './tracking-confirm';
import { useUploadNotice, type UploadNoticeInfo } from './upload-notice';
import { MicButton } from './voice-input';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';

interface Attachment {
  key: string;
  name: string;
  status: DocumentView['status'] | 'uploading';
  documentId: string | null;
  rejectionReason: string | null;
  noTextReason: string | null;
  duplicate: boolean;
}

/**
 * Message box with @mention autocomplete (US-014), the Discuss switch (US-017), the RULE-009 length hint and
 * file attachments (US-019, RULE-011: 25 MB per file, 10 files). Arrow keys move through suggestions, Enter or
 * Tab inserts, Escape closes; Ctrl+Enter sends.
 */
export function ChatComposer({
  threadId,
  agents,
  busy,
  onSend,
  uploadNotice,
}: {
  /** CR-009 (RULE-074): files attached here are chat attachments of this conversation. */
  threadId: string;
  agents: ChatAgent[];
  busy: boolean;
  onSend: (content: string, discuss: boolean, documentIds: string[]) => Promise<boolean>;
  uploadNotice: UploadNoticeInfo | null;
}) {
  const t = useTranslations('chat');
  const locale = useLocale() as Locale;
  const ids = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  const [caret, setCaret] = useState(0);
  const [discuss, setDiscuss] = useState(false);
  const [active, setActive] = useState(0);
  const [closed, setClosed] = useState(false);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const notice = useUploadNotice(uploadNotice);
  const tf = useTranslations('files');
  const uploading = files.some((f) => f.status === 'uploading');
  const tc = useTranslations('coordinator');
  const [reminder, setReminder] = useState<ParsedReminder | null>(null);
  const [tracking, setTracking] = useState<TrackingRequest | null>(null);
  const tt = useTranslations('tracking');
  const [status, setStatus] = useState<string | null>(null);
  const [fromVoice, setFromVoice] = useState(false);

  function patch(key: string, values: Partial<Attachment>) {
    setFiles((list) => list.map((f) => (f.key === key ? { ...f, ...values } : f)));
  }

  async function attach(list: FileList | null) {
    setFileError(null);
    const picked = [...(list ?? [])];
    if (picked.length === 0) return;
    if (files.length + picked.length > MAX_FILES) {
      setFileError(tf('tooManyFiles')); // RULE-011, EC-020
      return;
    }
    if (!(await notice.ensure())) return; // RULE-012
    const added = picked.map((file) => {
      const problem = precheck(file);
      return {
        file,
        item: {
          key: crypto.randomUUID(),
          name: file.name,
          status: problem ? ('rejected' as const) : ('uploading' as const),
          documentId: null,
          rejectionReason: problem,
          noTextReason: null,
          duplicate: false,
        },
      };
    });
    setFiles((current) => [...current, ...added.map((a) => a.item)]);
    await Promise.all(
      added
        .filter((a) => a.item.status === 'uploading')
        .map(async ({ file, item }) => {
          const result = await uploadFile(locale, file, { purpose: 'context', threadId });
          if (result.ok) {
            patch(item.key, {
              status: result.document.status,
              documentId: result.document.id,
              rejectionReason: result.document.rejectionReason,
              noTextReason: result.document.noTextReason,
              duplicate: result.duplicate,
            });
          } else {
            patch(item.key, { status: 'rejected', rejectionReason: result.code });
          }
        }),
    );
  }

  const mention = closed ? null : mentionAtCaret(text, caret);
  const options = useMemo(
    () => (mention ? mentionOptions(agents, mention.query, locale, t('team')) : []),
    [agents, locale, mention, t],
  );
  const open = options.length > 0;
  const length = [...text].length;
  const tooLong = length > MAX_MESSAGE_CHARS;

  function insert(index: number) {
    const option = options[index];
    if (!option || !mention) return;
    const next = `${text.slice(0, mention.start)}@${option.insert} ${text.slice(caret)}`;
    const position = mention.start + option.insert.length + 2;
    setText(next);
    setCaret(position);
    setActive(0);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(position, position);
    });
  }

  /** US-018: the transcript goes into the box for editing; it is sent only when the owner presses Send. */
  function addTranscript(transcript: string) {
    setText((current) => (current.trim() ? `${current.trimEnd()} ${transcript}` : transcript));
    setFromVoice(true);
    setStatus(null);
    requestAnimationFrame(() => box.current?.focus());
  }

  async function submit(skipReminder = false) {
    if (busy || uploading) return;
    setStatus(null);
    // US-033 / RULE-032: "remind me …" becomes a confirmation card; nothing is saved until confirmed.
    if (!skipReminder && files.length === 0 && isReminderRequest(text)) {
      const res = await api<ParsedReminder>(locale, '/reminders/parse', { method: 'POST', body: { text } });
      if (res.ok) {
        setReminder(res.data);
        return;
      }
    }
    // FR-028 / PQ-3: "@Legal track … every Monday" becomes a confirmation card; nothing is created until confirmed.
    if (!skipReminder && files.length === 0) {
      const request = parseTrackingRequest(text);
      if (request) {
        setReminder(null);
        setTracking(request);
        return;
      }
    }
    setReminder(null);
    setTracking(null);
    const documentIds = files.flatMap((f) =>
      f.documentId && f.status !== 'rejected' && f.status !== 'failed' ? [f.documentId] : [],
    );
    if (await onSend(text, discuss, documentIds)) {
      setText('');
      setCaret(0);
      setFiles([]);
      setFromVoice(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const step = e.key === 'ArrowDown' ? 1 : -1;
        setActive((i) => (i + step + options.length) % options.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        if (!e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          insert(active);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setClosed(true);
        return;
      }
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void submit();
    }
  }

  const listId = `${ids}-mentions`;
  return (
    <form
      {...nonCredentialFormProps}
      className="mt-4 rounded-lg border border-slate-200 bg-white p-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={`${ids}-text`} className="block text-sm font-medium">
        {t('composerLabel')}
      </label>
      <div className="relative">
        <textarea
          {...nonCredentialInputProps}
          id={`${ids}-text`}
          ref={box}
          value={text}
          dir="auto"
          rows={3}
          aria-describedby={`${ids}-hint ${ids}-count`}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open ? `${listId}-${active}` : undefined}
          aria-autocomplete="list"
          onChange={(e) => {
            setText(e.target.value);
            setCaret(e.target.selectionStart);
            setClosed(false);
            setActive(0);
          }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
          onKeyDown={onKeyDown}
          className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2"
          data-testid="composer"
        />
        {open ? (
          <ul
            id={listId}
            role="listbox"
            aria-label={t('suggestionsLabel')}
            className="absolute inset-x-0 bottom-full z-10 mb-1 max-h-64 overflow-auto rounded-md border border-slate-200 bg-white shadow-lg"
            data-testid="mention-options"
          >
            {options.map((option, i) => (
              <li
                key={option.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  insert(i);
                }}
                className={`cursor-pointer px-3 py-2 text-sm ${i === active ? 'bg-brand-700 text-white' : 'hover:bg-slate-50'}`}
              >
                <span className="font-medium">{option.label}</span>{' '}
                <bdi dir="ltr" className="opacity-80">
                  @{option.insert}
                </bdi>
                <span className={`block truncate text-xs ${i === active ? 'text-white' : 'text-slate-600'}`}>
                  {option.role}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <p id={`${ids}-hint`} className="mt-1 text-xs text-slate-600">
        {fromVoice ? tc('voiceCheckHint') : t('composerHint')}
      </p>
      {reminder ? (
        <ReminderConfirm
          parsed={reminder}
          onCancel={() => setReminder(null)}
          onSaved={() => {
            setReminder(null);
            setText('');
            setCaret(0);
            setFromVoice(false);
            setStatus(tc('reminderSaved'));
          }}
          extraAction={{ label: tc('sendAsMessage'), run: () => void submit(true) }}
        />
      ) : null}
      {tracking ? (
        <TrackingConfirm
          request={tracking}
          agents={agents}
          onCancel={() => setTracking(null)}
          onSaved={() => {
            setTracking(null);
            setText('');
            setCaret(0);
            setFromVoice(false);
            setStatus(tt('saved'));
          }}
          extraAction={{ label: tt('sendAsMessage'), run: () => void submit(true) }}
        />
      ) : null}
      {status ? (
        <p role="status" className="mt-2 text-sm text-green-800" data-testid="composer-status">
          {status}
        </p>
      ) : null}
      {files.length > 0 ? (
        <ul aria-label={tf('attachmentsLabel')} className="mt-2 space-y-1" data-testid="attachments">
          {files.map((f) => (
            <li key={f.key} className="flex flex-wrap items-center gap-2 text-sm">
              <bdi className="min-w-0 break-all font-medium">{f.name}</bdi>
              <FileStatus
                status={f.status}
                rejectionReason={f.rejectionReason}
                noTextReason={f.noTextReason}
              />
              {f.duplicate ? <span className="text-xs text-slate-600">{tf('duplicate')}</span> : null}
              <button
                type="button"
                onClick={() => setFiles((list) => list.filter((x) => x.key !== f.key))}
                className="text-xs text-brand-700 underline"
              >
                {tf('remove', { name: f.name })}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {fileError ? (
        <p role="alert" className="mt-1 text-sm text-red-800">
          {fileError}
        </p>
      ) : null}
      <p
        id={`${ids}-count`}
        className={`mt-1 text-xs ${tooLong ? 'font-semibold text-red-800' : 'text-slate-600'}`}
        aria-live={tooLong ? 'polite' : 'off'}
      >
        <bdi dir="ltr">{t('charCount', { count: length, max: MAX_MESSAGE_CHARS })}</bdi>
        {tooLong ? ` ${t('tooLongHint')}` : null}
      </p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2 text-sm">
          <input
            {...nonCredentialInputProps}
            id={`${ids}-discuss-box`}
            type="checkbox"
            checked={discuss}
            onChange={(e) => setDiscuss(e.target.checked)}
            className="mt-1"
            aria-describedby={`${ids}-discuss`}
          />
          <span>
            <label htmlFor={`${ids}-discuss-box`} className="font-medium">
              {t('discuss')}
            </label>
            <span id={`${ids}-discuss`} className="block text-xs text-slate-600">
              {t('discussHint')}
            </span>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            {...nonCredentialInputProps}
            ref={fileInput}
            id={`${ids}-files`}
            type="file"
            multiple
            accept={ACCEPT}
            className="sr-only"
            data-testid="attach-input"
            onChange={(e) => {
              void attach(e.target.files);
              e.target.value = '';
            }}
          />
          <MicButton onText={addTranscript} disabled={busy} />
          <label
            htmlFor={`${ids}-files`}
            title={tf('attachHint')}
            className="cursor-pointer rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 focus-within:outline"
          >
            {tf('attach')}
          </label>
          <button
            type="submit"
            disabled={busy || uploading}
            className="rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-60"
          >
            {busy ? t('sending') : t('send')}
          </button>
        </div>
      </div>
      {notice.dialog}
    </form>
  );
}
