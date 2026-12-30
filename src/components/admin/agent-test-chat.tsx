'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api, type Problem } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { MessageText } from '../message-text';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL, SELECT } from '../ui/field';
import { useSingleRun } from './use-single-run';

interface TestMessage {
  from: 'staff' | 'agent';
  text: string;
}

/** API-239: the whole test chat goes with every message, at most this many. */
const MAX_MESSAGES = 20;
const problemText = ({ title, detail }: Problem) => (detail ? `${title} ${detail}` : title);

/** US-140 (RULE-143): a test chat with one version of an agent. It exists only on this page. */
export function AgentTestChat({
  agentId,
  version,
  name,
  skills,
}: {
  agentId: string;
  version: number;
  name: string;
  skills: { key: string; name: string }[];
}) {
  const t = useTranslations('admin.agents');
  const locale = useLocale() as Locale;
  const id = useId();
  const [messages, setMessages] = useState<TestMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [skill, setSkill] = useState('');
  const [left, setLeft] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useSingleRun();
  const full = messages.length >= MAX_MESSAGES;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    void run(async () => {
      setError(null);
      const asked: TestMessage[] = [...messages, { from: 'staff', text }];
      setMessages(asked);
      setDraft('');
      const res = await api<{ text: string; testsLeftToday: number }>(
        locale,
        `/admin/catalogue/agents/${agentId}/versions/${version}/test`,
        { method: 'POST', body: { messages: asked, ...(skill ? { skill } : {}) } },
      );
      if (!res.ok) {
        setMessages(messages);
        setDraft(text);
        return setError(problemText(res.problem));
      }
      setLeft(res.data.testsLeftToday);
      setMessages([...asked, { from: 'agent', text: res.data.text }]);
    });
  }

  return (
    <section className={`${CARD} p-4 sm:p-5`} aria-labelledby={`${id}-title`} data-testid="agent-test">
      <SectionTitle id={`${id}-title`}>{t('testTitle', { version })}</SectionTitle>
      <p className={HINT}>{t('testHelp')}</p>
      <ol className="mt-3 grid gap-3" aria-live="polite">
        {messages.map((message, i) => (
          <li
            key={i}
            className={`rounded-control border border-line p-3 text-sm break-words ${message.from === 'staff' ? 'bg-surface' : ''}`}
          >
            <p className="mb-1 text-xs font-semibold text-mute">
              {message.from === 'staff' ? t('testYou') : <bdi>{name}</bdi>}
            </p>
            {message.from === 'staff' ? (
              <p dir="auto" className="whitespace-pre-wrap">
                {message.text}
              </p>
            ) : (
              <MessageText text={message.text} uiLanguage={locale} />
            )}
          </li>
        ))}
        {busy ? <li className="text-sm text-mute">{t('testWaiting')}</li> : null}
      </ol>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      {full ? <p className="mt-3 text-sm">{t('testFull')}</p> : null}
      <form {...nonCredentialFormProps} onSubmit={onSubmit} className="mt-3">
        {skills.length > 0 ? (
          <label className={`${LABEL} mb-3`}>
            {t('testSkill')}
            <select
              {...nonCredentialInputProps}
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              className={`mt-1 ${SELECT}`}
            >
              <option value="">{t('testNoSkill')}</option>
              {skills.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className={LABEL}>
          {t('testMessage')}
          <textarea
            {...nonCredentialInputProps}
            name="message"
            required
            rows={3}
            maxLength={20_000}
            dir="auto"
            value={draft}
            disabled={full}
            onChange={(e) => setDraft(e.target.value)}
            className={`mt-1 ${INPUT}`}
          />
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" loading={busy} disabled={full}>
            {t('testSend')}
          </Button>
          {messages.length > 0 ? (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => setMessages([])}>
              {t('testNew')}
            </Button>
          ) : null}
          {left === null ? null : <span className="text-xs text-mute">{t('testLeft', { count: left })}</span>}
        </div>
      </form>
    </section>
  );
}
