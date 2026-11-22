'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { MAX_MESSAGE_CHARS, mentionAtCaret, mentionOptions, type ChatAgent } from './chat-types';

/**
 * Message box with @mention autocomplete (US-014), the Discuss switch (US-017) and the RULE-009 length hint.
 * Arrow keys move through suggestions, Enter or Tab inserts, Escape closes; Ctrl+Enter sends.
 */
export function ChatComposer({
  agents,
  busy,
  onSend,
}: {
  agents: ChatAgent[];
  busy: boolean;
  onSend: (content: string, discuss: boolean) => Promise<boolean>;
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

  async function submit() {
    if (busy) return;
    if (await onSend(text, discuss)) {
      setText('');
      setCaret(0);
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
        {t('composerHint')}
      </p>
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
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 disabled:opacity-60"
        >
          {busy ? t('sending') : t('send')}
        </button>
      </div>
    </form>
  );
}
