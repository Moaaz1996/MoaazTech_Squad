'use client';

import { useLocale, useTranslations } from 'next-intl';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';

import type { Locale } from '@/lib/i18n/config';
import { parseTrackingRequest, type TrackingRequest } from '@/lib/tracking-request';

import {
  MAX_MESSAGE_CHARS,
  mentionAtCaret,
  mentionOptions,
  type ChatAgent,
  type SkillView,
} from './chat-types';
import { useIsAdmin } from './account-role';
import { api } from './api-client';
import { FileStatus } from './file-status';
import { useCloudFiles, type CloudFile, type CloudFiles } from './cloud-files';
import { ACCEPT, MAX_FILES, precheck, uploadFile, type DocumentView } from './file-upload';
import { isReminderRequest, ReminderConfirm, type ParsedReminder } from './reminder-confirm';
import { SkillPicker, skillText } from './skill-picker';
import { TrackingConfirm } from './tracking-confirm';
import { useUploadNotice, type UploadNoticeInfo } from './upload-notice';
import { MicButton } from './voice-input';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { AgentAvatar } from './ui/agent-avatar';
import { Button, buttonClasses } from './ui/button';
import { CHECK, INPUT } from './ui/field';
import { Icon } from './ui/icons';
import { useToast } from './ui/toast';
import { useInWorkspace } from './use-app-path';

interface Attachment {
  key: string;
  name: string;
  status: DocumentView['status'] | 'uploading';
  documentId: string | null;
  rejectionReason: string | null;
  noTextReason: string | null;
  duplicate: boolean;
}

const LIST_MAX = 256; // 16rem, the most the suggestion list ever shows before it scrolls
const LIST_GAP = 8; // the gap between the box and the list, and the margin kept to the screen edge

/**
 * DEF-034: where the suggestion list opens. It goes above the box when there is room (the box is near the bottom
 * of the screen), otherwise below, and when neither side fits the whole list it takes the larger side and scrolls.
 * It is measured before paint and again on resize and scroll, so the list never leaves the viewport.
 */
function useListPlacement(open: boolean, anchor: RefObject<HTMLElement | null>, size: number) {
  const ref = useRef<HTMLUListElement>(null);
  const [state, setState] = useState<{ placement: 'above' | 'below'; maxHeight: number }>({
    placement: 'above',
    maxHeight: LIST_MAX,
  });
  useLayoutEffect(() => {
    if (!open) return;
    function measure() {
      const box = anchor.current?.getBoundingClientRect();
      if (!box) return;
      // The phone header sticks to the top of the screen and would cover the top of the list (z-30).
      const bar = document.querySelector('[data-sticky-top]')?.getBoundingClientRect();
      const top = bar && bar.height > 0 ? Math.max(bar.bottom, 0) : 0;
      const above = box.top - top - 2 * LIST_GAP;
      const below = window.innerHeight - box.bottom - 2 * LIST_GAP;
      const wanted = Math.min(ref.current ? ref.current.scrollHeight + 2 : LIST_MAX, LIST_MAX);
      const placement = above >= wanted || above >= below ? 'above' : 'below';
      const room = Math.max(Math.floor(placement === 'above' ? above : below), 0);
      const next = { placement, maxHeight: Math.min(LIST_MAX, room) } as const;
      setState((old) => (old.placement === next.placement && old.maxHeight === next.maxHeight ? old : next));
    }
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, anchor, size]);
  return [ref, state.placement, state.maxHeight] as const;
}

/**
 * Message box with @mention autocomplete (US-014), the Discuss switch (US-017), the RULE-009 length hint and
 * file attachments (US-019, RULE-011: 25 MB per file, 10 files). Arrow keys move through suggestions, Enter or
 * Tab inserts, Escape closes; Ctrl+Enter sends.
 */
export function ChatComposer({
  threadId,
  agents,
  skills,
  busy,
  onSend,
  sentCount,
  uploadNotice,
  cloud,
  initialText = '',
}: {
  /** CR-009 (RULE-074): files attached here are chat attachments of this conversation. */
  threadId: string;
  agents: ChatAgent[];
  /** RULE-164: the skills this person may use. */
  skills: SkillView[];
  busy: boolean;
  onSend: (
    content: string,
    discuss: boolean,
    documentIds: string[],
    skill: SkillView | null,
  ) => Promise<boolean>;
  /** DEF-035: counts accepted messages of this thread, whichever way they were sent (Send, dialog or picker). */
  sentCount: number;
  uploadNotice: UploadNoticeInfo | null;
  cloud: CloudFiles;
  /** CR-034 (FR-191): the expert chosen on Home is already called. */
  initialText?: string;
}) {
  const t = useTranslations('chat');
  const locale = useLocale() as Locale;
  const ids = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  /** US-013 / DEF-031: where the caret goes once React has committed the text of an inserted mention. */
  const pendingCaret = useRef<number | null>(null);
  const [text, setText] = useState(initialText);
  const [caret, setCaret] = useState(initialText.length);
  const [discuss, setDiscuss] = useState(false);
  const [active, setActive] = useState(0);
  const [closed, setClosed] = useState(false);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const notice = useUploadNotice(uploadNotice);
  const isAdmin = useIsAdmin();
  const tf = useTranslations('files');
  const uploading = files.some((f) => f.status === 'uploading');
  const tc = useTranslations('coordinator');
  const [reminder, setReminder] = useState<ParsedReminder | null>(null);
  const [tracking, setTracking] = useState<TrackingRequest | null>(null);
  const tt = useTranslations('tracking');
  const toast = useToast();
  const inWorkspace = useInWorkspace();
  const [skill, setSkill] = useState<SkillView | null>(null);
  const [choosingSkill, setChoosingSkill] = useState(false);
  const [fromVoice, setFromVoice] = useState(false);
  const [seenSent, setSeenSent] = useState(sentCount);
  // DEF-035: a message accepted through the "send to N agents" dialog or the agent picker never returns through
  // submit(), so the thread view counts every accepted message and the box is emptied here, in the same commit.
  if (sentCount !== seenSent) {
    setSeenSent(sentCount);
    setText('');
    setCaret(0);
    setFiles([]);
    setFromVoice(false);
    setSkill(null); // RULE-164: a skill is for one message
  }

  function patch(key: string, values: Partial<Attachment>) {
    setFiles((list) => list.map((f) => (f.key === key ? { ...f, ...values } : f)));
  }

  const attach = (list: FileList | null) =>
    attachFiles(
      [...(list ?? [])].map((file) => ({
        name: file.name,
        problem: precheck(file),
        send: (target) => uploadFile(locale, file, target),
      })),
    );
  /** The message that is not sent yet survives the way to Google's window and back (US-148). */
  const draftKey = `draft:${threadId}`;
  const cloudFiles = useCloudFiles({
    cloud,
    place: threadId,
    size: 'sm',
    limit: Math.max(0, MAX_FILES - files.length),
    onChosen: (chosen) => void attachFiles(chosen),
    onLeave: () => window.sessionStorage.setItem(draftKey, JSON.stringify({ text, files })),
  });
  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = window.sessionStorage.getItem(draftKey);
      if (!saved) return;
      window.sessionStorage.removeItem(draftKey);
      const draft = JSON.parse(saved) as { text: string; files: Attachment[] };
      setText(draft.text);
      setFiles(draft.files);
    });
    return () => clearTimeout(timer);
  }, [draftKey]);

  async function attachFiles(
    picked: (CloudFile & { problem?: 'FILE_TYPE_NOT_ALLOWED' | 'FILE_TOO_LARGE' | null })[],
  ) {
    setFileError(null);
    if (picked.length === 0) return;
    if (files.length + picked.length > MAX_FILES) {
      setFileError(tf('tooManyFiles')); // RULE-011, EC-020
      return;
    }
    if (!(await notice.ensure())) return; // RULE-012
    const added = picked.map((file) => {
      const problem = file.problem ?? null;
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
          const result = await file.send({ purpose: 'context', threadId });
          if (result.ok) {
            patch(item.key, {
              name: result.document.filename,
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
  const [listRef, placement, listMaxHeight] = useListPlacement(open, box, options.length);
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
    pendingCaret.current = position;
  }

  // DEF-031: set the caret in the same commit as the new text, before the browser handles the next key. A caret
  // set later (requestAnimationFrame) could land after a fast keystroke and move it back in front of that key.
  useLayoutEffect(() => {
    const position = pendingCaret.current;
    const el = box.current;
    if (position === null || !el) return;
    pendingCaret.current = null;
    el.focus();
    el.setSelectionRange(position, position);
  });

  /** US-018: the transcript goes into the box for editing; it is sent only when the owner presses Send. */
  function addTranscript(transcript: string) {
    setText((current) => (current.trim() ? `${current.trimEnd()} ${transcript}` : transcript));
    setFromVoice(true);
    requestAnimationFrame(() => box.current?.focus());
  }

  async function submit(skipReminder = false) {
    if (busy || uploading) return;
    const plain = skipReminder || skill !== null || files.length > 0;
    // US-033 / RULE-032: "remind me …" becomes a confirmation card; nothing is saved until confirmed.
    if (!plain && isReminderRequest(text)) {
      const res = await api<ParsedReminder>(locale, '/reminders/parse', { method: 'POST', body: { text } });
      if (res.ok) {
        setReminder(res.data);
        return;
      }
    }
    // FR-028 / PQ-3: "@Legal track … every Monday" becomes a confirmation card; nothing is created until confirmed.
    if (!plain) {
      const request = inWorkspace ? null : parseTrackingRequest(text); // CR-028: no tracking in the workspace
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
    if (isAdmin && !(await notice.ensure())) return; // RULE-012, DEF-046: a new text of the notice is asked here too
    await onSend(text, discuss, documentIds, skill); // the box is emptied by `sentCount` once the server accepts it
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
  const chosen = skill ? skillText(skill, locale) : null;
  const skillAgent = skill ? agents.find((a) => a.id === skill.agentId) : undefined;
  return (
    <form
      {...nonCredentialFormProps}
      className="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-line bg-bg/95 px-4 pt-3 pb-3 backdrop-blur sm:static sm:mx-0 sm:rounded-panel sm:border sm:bg-surface sm:p-4 sm:shadow-card sm:backdrop-blur-none"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={`${ids}-text`} className="sr-only">
        {t('composerLabel')}
      </label>
      {skill && chosen ? (
        <div
          className="mb-2 flex animate-popover-in items-center gap-2 rounded-control bg-accent-soft px-3 py-2 text-sm text-accent-ink"
          data-testid="chosen-skill"
        >
          <Icon name="ai" size={16} />
          <span className="min-w-0 flex-1">
            <bdi className="font-semibold">{chosen.name}</bdi>
            {skillAgent ? (
              <>
                {' · '}
                <bdi>{locale === 'ar' ? skillAgent.nameAr : skillAgent.nameEn}</bdi>
              </>
            ) : null}
            <span className="block text-xs" dir="auto">
              {chosen.hint}
            </span>
          </span>
          <button
            type="button"
            onClick={() => setSkill(null)}
            className="grid size-7 shrink-0 place-items-center rounded-chip hover:bg-surface"
          >
            <Icon name="close" size={14} />
            <span className="sr-only">{t('skillRemove', { name: chosen.name })}</span>
          </button>
        </div>
      ) : null}
      <div className="relative">
        <textarea
          {...nonCredentialInputProps}
          id={`${ids}-text`}
          ref={box}
          value={text}
          dir="auto"
          rows={3}
          placeholder={chosen?.hint ?? t('composerLabel')}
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
          className={`${INPUT} max-h-60 min-h-12 resize-y rounded-[18px] px-4 py-3 max-sm:h-16`}
          data-testid="composer"
        />
        {open ? (
          <ul
            id={listId}
            role="listbox"
            aria-label={t('suggestionsLabel')}
            ref={listRef}
            style={{ maxHeight: listMaxHeight }}
            className={`absolute inset-x-0 z-10 animate-popover-in overflow-auto rounded-card border border-line bg-surface p-1 shadow-pop ${
              placement === 'below' ? 'top-full mt-2' : 'bottom-full mb-2'
            }`}
            data-testid="mention-options"
            data-placement={placement}
          >
            {options.map((option, i) => {
              const agent = agents.find((a) => a.id === option.key);
              return (
                <li
                  key={option.key}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insert(i);
                  }}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-control px-2.5 py-2 text-sm ${
                    i === active ? 'bg-accent-soft text-accent-ink' : 'hover:bg-surface-2'
                  }`}
                >
                  {agent ? (
                    <AgentAvatar
                      agent={{ id: agent.id, slug: agent.slug, colour: agent.colour, name: option.label }}
                      size="sm"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="grid size-6 shrink-0 place-items-center rounded-[8px] bg-brand-gradient-strong text-[11px] font-semibold text-on-brand"
                    >
                      @
                    </span>
                  )}
                  <span className="min-w-0">
                    {/* DEF-034: the name and the alias are separate isolated runs, so Arabic text around them can
                        never reorder the "@" (the alias is always read left to right, as a chip). */}
                    <bdi className="font-medium" data-testid="mention-name">
                      {option.label}
                    </bdi>
                    {option.key === 'team' ? null : (
                      <>
                        {' '}
                        <bdi
                          dir="ltr"
                          className="inline-block rounded-chip bg-surface-2 px-1.5 text-xs text-mute [unicode-bidi:isolate]"
                          data-testid="mention-alias"
                        >{`@${option.insert}`}</bdi>
                      </>
                    )}
                    <span
                      className={`block truncate text-xs ${i === active ? 'text-accent-ink' : 'text-mute'}`}
                    >
                      {option.role}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
      <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs text-mute">
        <p id={`${ids}-hint`} className={fromVoice ? '' : 'max-sm:sr-only'}>
          {fromVoice ? tc('voiceCheckHint') : t('composerHint')}
        </p>
        <p
          id={`${ids}-count`}
          className={tooLong ? 'font-semibold text-err' : ''}
          aria-live={tooLong ? 'polite' : 'off'}
        >
          <bdi dir="ltr" className="tabular-nums">
            {t('charCount', { count: length, max: MAX_MESSAGE_CHARS })}
          </bdi>
          {tooLong ? ` ${t('tooLongHint')}` : null}
        </p>
      </div>
      {reminder ? (
        <ReminderConfirm
          parsed={reminder}
          onCancel={() => setReminder(null)}
          onSaved={() => {
            setReminder(null);
            setText('');
            setCaret(0);
            setFromVoice(false);
            toast(tc('reminderSaved'));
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
            toast(tt('saved'));
          }}
          extraAction={{ label: tt('sendAsMessage'), run: () => void submit(true) }}
        />
      ) : null}
      {files.length > 0 ? (
        <ul
          aria-label={tf('attachmentsLabel')}
          className="mt-2 flex flex-wrap gap-2"
          data-testid="attachments"
        >
          {files.map((f) => (
            <li
              key={f.key}
              className="flex min-w-0 max-w-full flex-wrap items-center gap-2 rounded-control border border-line bg-surface px-2.5 py-1.5 text-sm"
            >
              <Icon name="file" size={16} className="text-mute" />
              <bdi className="min-w-0 font-medium break-all">{f.name}</bdi>
              <FileStatus
                status={f.status}
                rejectionReason={f.rejectionReason}
                noTextReason={f.noTextReason}
              />
              {f.duplicate ? <span className="text-xs text-mute">{tf('duplicate')}</span> : null}
              <button
                type="button"
                onClick={() => setFiles((list) => list.filter((x) => x.key !== f.key))}
                className="grid size-7 place-items-center rounded-chip text-mute hover:bg-surface-2 hover:text-err"
              >
                <Icon name="close" size={14} />
                <span className="sr-only">{tf('remove', { name: f.name })}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {fileError ? (
        <p role="alert" className="mt-1 text-sm text-err">
          {fileError}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2 text-sm">
          <input
            {...nonCredentialInputProps}
            id={`${ids}-discuss-box`}
            type="checkbox"
            checked={discuss}
            onChange={(e) => setDiscuss(e.target.checked)}
            className={`${CHECK} mt-1`}
            aria-describedby={`${ids}-discuss`}
          />
          <span>
            <label htmlFor={`${ids}-discuss-box`} className="font-medium">
              {t('discuss')}
            </label>
            <span id={`${ids}-discuss`} className="block text-xs text-mute max-sm:sr-only">
              {t('discussHint')}
            </span>
          </span>
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <input
            {...nonCredentialInputProps}
            ref={fileInput}
            id={`${ids}-files`}
            type="file"
            multiple
            accept={ACCEPT}
            className="peer sr-only"
            data-testid="attach-input"
            onChange={(e) => {
              void attach(e.target.files);
              e.target.value = '';
            }}
          />
          {skills.length > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              aria-haspopup="dialog"
              onClick={() => setChoosingSkill(true)}
              data-testid="skills-button"
            >
              <Icon name="ai" size={16} />
              {t('skills')}
            </Button>
          ) : null}
          <MicButton onText={addTranscript} disabled={busy} />
          <label
            htmlFor={`${ids}-files`}
            title={tf('attachHint')}
            className={`${buttonClasses('secondary', 'sm')} cursor-pointer peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent`}
          >
            <Icon name="attach" size={16} />
            {tf('attach')}
          </label>
          {cloudFiles.button}
          <Button type="submit" size="sm" disabled={busy || uploading} className="min-w-24">
            <Icon name="send" size={16} className="rtl:-scale-x-100" />
            {busy ? t('sending') : t('send')}
          </Button>
        </div>
      </div>
      <SkillPicker
        open={choosingSkill}
        skills={skills}
        agents={agents}
        onClose={() => setChoosingSkill(false)}
        onChoose={(next) => {
          setSkill(next);
          setChoosingSkill(false);
        }}
      />
      {notice.dialog}
      {cloudFiles.dialog}
    </form>
  );
}
