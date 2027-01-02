'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { pageOf, pagingOf } from '@/lib/page-numbers';
import type { Rows } from '@/lib/rows';

import { api } from './api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { Button } from './ui/button';
import { Card, SectionTitle } from './ui/card';
import { Chip } from './ui/chip';
import { useConfirm } from './ui/dialog';
import { EmptyState } from './ui/empty-state';
import { INPUT } from './ui/field';
import { Pagination } from './ui/pagination';
import { useToast } from './ui/toast';
import { Toggle } from './ui/toggle';
import { useAddress } from './ui/use-address';
import { useRows } from './ui/use-rows';

/** API `AgentMemory` (API-251). */
interface MemoryView {
  id: string;
  kind: 'fact' | 'preference';
  content: string;
  edited: boolean;
  date: string;
}

export interface MemoriesView {
  enabled: boolean;
  agents: { agentId: string; nameEn: string; nameAr: string; memories: MemoryView[] }[];
}

const MAX_CHARS = 300;

/** US-162 (RULE-165): what each agent remembers about this person: read, correct, delete, switch off. */
export function MemoryManager({ initial, rows: initialRows }: { initial: MemoriesView; rows: Rows }) {
  const t = useTranslations('memory');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const toast = useToast();
  const [data, setData] = useState(initial);
  const [address, go] = useAddress();
  const [rows, setRows] = useRows('memory', initialRows);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, confirmElement] = useConfirm();

  /** Runs one request; false when it was refused (the reason is on the page). */
  async function call<T>(path: string, init: { method: string; body?: unknown }): Promise<T | true | false> {
    setBusy(true);
    setError(null);
    const res = await api<T>(locale, path, init);
    setBusy(false);
    if (res.ok) return res.data ?? true;
    setError(res.problem.title);
    return false;
  }
  const change = (id: string, next: MemoryView | null) =>
    setData((d) => ({
      ...d,
      agents: d.agents
        .map((a) => ({
          ...a,
          memories: a.memories.flatMap((m) => (m.id === id ? (next ? [next] : []) : [m])),
        }))
        .filter((a) => a.memories.length > 0),
    }));

  async function toggle(enabled: boolean) {
    const res = await call(`/memories`, { method: 'PUT', body: { enabled } });
    if (res === false) return;
    setData((d) => ({ ...d, enabled }));
    toast(t(enabled ? 'turnedOn' : 'turnedOff'));
  }
  async function save(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const content = String(new FormData(event.currentTarget).get('memory') ?? '').trim();
    if (!content) return;
    const res = await call<MemoryView>(`/memories/${id}`, { method: 'PATCH', body: { content } });
    if (typeof res === 'boolean') return;
    change(id, res);
    setEditing(null);
    toast(t('saved'));
  }
  async function remove(memory: MemoryView) {
    if (!(await confirm({ title: t('deleteTitle'), description: memory.content, confirmLabel: t('delete') })))
      return;
    if ((await call(`/memories/${memory.id}`, { method: 'DELETE' })) === false) return;
    change(memory.id, null);
    toast(t('deleted'));
  }
  async function removeAll(agentId: string, name: string) {
    const ok = await confirm({
      title: t('deleteAllTitle', { name }),
      description: t('deleteAllHelp'),
      confirmLabel: t('deleteAll'),
    });
    if (!ok || (await call(`/memories?agentId=${agentId}`, { method: 'DELETE' })) === false) return;
    setData((d) => ({ ...d, agents: d.agents.filter((a) => a.agentId !== agentId) }));
    toast(t('deleted'));
  }

  // RULE-198: all memories are here already, so the pages are made in the browser; an agent can go on over two pages.
  const all = data.agents.flatMap((a) => a.memories.map((m) => m.id));
  const paging = pagingOf(pageOf(address.get('page')), rows, all.length);
  const onPage = new Set(all.slice((paging.page - 1) * rows, paging.page * rows));
  const open = (page: number) => go({ page: page > 1 ? String(page) : null, rows: null });
  const shown = data.agents
    .map((a) => ({ ...a, memories: a.memories.filter((m) => onPage.has(m.id)) }))
    .filter((a) => a.memories.length > 0);

  return (
    <div className="grid gap-5" data-testid="agent-memory">
      <Card>
        <Toggle
          id="agent-memory-switch"
          label={t('switch')}
          hint={t(data.enabled ? 'onHelp' : 'offHelp')}
          checked={data.enabled}
          disabled={busy}
          onChange={(e) => void toggle(e.target.checked)}
        />
      </Card>
      <p className="max-w-prose text-sm text-mute">{t('intro')}</p>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      {data.agents.length === 0 ? (
        <EmptyState icon="knowledge" testId="memory-empty">
          {t(data.enabled ? 'empty' : 'emptyOff')}
        </EmptyState>
      ) : null}
      {shown.map((agent) => {
        const name = locale === 'ar' ? agent.nameAr : agent.nameEn;
        return (
          <Card key={agent.agentId} as="section" aria-label={name} data-testid="memory-agent">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SectionTitle>
                <bdi>{name}</bdi>
              </SectionTitle>
              <Button
                variant="danger"
                size="xs"
                disabled={busy}
                onClick={() => void removeAll(agent.agentId, name)}
              >
                {t('deleteAll')}
              </Button>
            </div>
            <ul className="mt-3 divide-y divide-line">
              {agent.memories.map((m) => (
                <li key={m.id} className="py-3" data-testid="memory-entry">
                  {editing === m.id ? (
                    <form {...nonCredentialFormProps} onSubmit={(e) => void save(e, m.id)}>
                      <label htmlFor={`memory-${m.id}`} className="sr-only">
                        {t('editLabel')}
                      </label>
                      <textarea
                        {...nonCredentialInputProps}
                        id={`memory-${m.id}`}
                        name="memory"
                        required
                        rows={2}
                        maxLength={MAX_CHARS}
                        dir="auto"
                        defaultValue={m.content}
                        className={INPUT}
                      />
                      <div className="mt-2 flex gap-2">
                        <Button type="submit" size="xs" loading={busy}>
                          {t('save')}
                        </Button>
                        <Button variant="ghost" size="xs" onClick={() => setEditing(null)}>
                          {t('cancel')}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                      <div className="min-w-0 flex-1 basis-60">
                        <p dir="auto" className="break-words">
                          {m.content}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-mute">
                          <Chip tone={m.kind === 'preference' ? 'accent' : 'neutral'}>
                            {t(`kind_${m.kind}`)}
                          </Chip>
                          <bdi>{format.dateTime(new Date(m.date), { dateStyle: 'medium' })}</bdi>
                          {m.edited ? <span>{t('edited')}</span> : null}
                        </p>
                      </div>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="xs" onClick={() => setEditing(m.id)}>
                          {t('edit')}
                          <span className="sr-only">: {m.content}</span>
                        </Button>
                        <Button variant="danger" size="xs" disabled={busy} onClick={() => void remove(m)}>
                          {t('delete')}
                          <span className="sr-only">: {m.content}</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
      <Pagination
        paging={paging}
        label={t('pagesLabel')}
        onPage={open}
        rows={rows}
        onRows={(next, to) => {
          setRows(next);
          open(to);
        }}
      />
      {confirmElement}
    </div>
  );
}
