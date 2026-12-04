'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { AccessPicker, accessBody, accessComplete } from './access-picker';
import { api } from './api-client';
import { FileStatus } from './file-status';
import {
  ACCEPT,
  MAX_FILES,
  precheck,
  uploadFile,
  type DocumentView,
  type KnowledgeAccessView,
} from './file-upload';
import { FormMessage } from './form-message';
import { nonCredentialInputProps } from './form-fields';
import type { KbAgentChoice } from './kb-manager';
import { useNameConflict } from './name-conflict-dialog';
import { useUploadNotice, type UploadNoticeInfo } from './upload-notice';

interface TrashView {
  type: string;
  id: string;
  title: string;
  purgeAt: string;
}

/**
 * Knowledge → Files (CR-009; US-058, US-059, US-060; FR-049, FR-095, FR-096, FR-097): one "Add knowledge file"
 * action with the agent-access picker (default all agents). A ready file is added to knowledge by itself
 * (RULE-074); the list shows each file's agents and its number of items, lets the owner change the agents
 * (RULE-076) or delete the file (its items stay, RULE-064), and keeps the files' Trash. A name already used by a
 * live file asks Replace or Cancel (RULE-077). Chat attachments are never listed here.
 */
export function KnowledgeFiles({
  agents,
  uploadNotice,
}: {
  agents: KbAgentChoice[];
  uploadNotice: UploadNoticeInfo | null;
}) {
  const t = useTranslations('knowledgeFiles');
  const tf = useTranslations('files');
  const tc = useTranslations('nameConflict');
  const ta = useTranslations('access');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const ids = useId();
  const notice = useUploadNotice(uploadNotice);
  const conflict = useNameConflict();
  const [docs, setDocs] = useState<DocumentView[]>([]);
  const [trash, setTrash] = useState<TrashView[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [access, setAccess] = useState<KnowledgeAccessView>({ scope: 'shared' });
  const [editing, setEditing] = useState<{ id: string; access: KnowledgeAccessView } | null>(null);
  // DEF-029: files whose "add to knowledge" request is in flight. The ref blocks a second click before React
  // re-renders; the state disables the button.
  const adding = useRef(new Set<string>());
  const [addingIds, setAddingIds] = useState<ReadonlySet<string>>(new Set());

  const load = useCallback(
    () =>
      Promise.all([
        api<{ items: DocumentView[] }>(locale, '/documents?purpose=knowledge&limit=100'),
        api<{ items: TrashView[] }>(locale, '/trash?limit=100'),
      ]).then(([list, bin]) => {
        if (list.ok) setDocs(list.data.items);
        if (bin.ok) setTrash(bin.data.items.filter((x) => x.type === 'document'));
      }),
    [locale],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const agentName = (id: string) => {
    const a = agents.find((x) => x.id === id);
    return a ? (locale === 'ar' ? a.nameAr : a.nameEn) : '';
  };

  function accessLabel(value: KnowledgeAccessView | undefined): string {
    if (!value || value.scope === 'shared') return ta('allAgents');
    const names = (value.agentIds ?? []).map(agentName).filter(Boolean);
    return names.length > 0 ? names.join(locale === 'ar' ? '، ' : ', ') : ta('needsAgents');
  }

  /** API-056: for a file that is not in knowledge yet (an earlier add failed or stopped). */
  async function addToKnowledge(id: string) {
    if (adding.current.has(id)) return;
    adding.current.add(id);
    setAddingIds(new Set(adding.current));
    try {
      const res = await api(locale, '/kb/items/from-document', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: { documentId: id },
      });
      setMessage(
        res.ok ? { kind: 'success', text: t('addStarted') } : { kind: 'error', text: res.problem.title },
      );
    } finally {
      adding.current.delete(id);
      setAddingIds(new Set(adding.current));
    }
  }

  async function upload(files: FileList | null) {
    const picked = [...(files ?? [])];
    setMessage(null);
    if (picked.length === 0) return;
    if (picked.length > MAX_FILES) {
      setMessage({ kind: 'error', text: tf('tooManyFiles') });
      return;
    }
    if (!accessComplete(access)) {
      setMessage({ kind: 'error', text: ta('chooseAgent') });
      return;
    }
    if (!(await notice.ensure())) return;
    setBusy(true);
    const problems: string[] = [];
    const notes: string[] = [];
    let added = 0;
    for (const file of picked) {
      const pre = precheck(file);
      if (pre) {
        problems.push(`${file.name}: ${tf(`reject_${pre}`)}`);
        continue;
      }
      let result = await uploadFile(locale, file, { purpose: 'knowledge', access: accessBody(access) });
      // RULE-077 (ENH-005): one live knowledge file per name; the owner chooses Replace or Cancel.
      if (!result.ok && result.code === 'DOCUMENT_NAME_EXISTS' && result.existing) {
        if (!(await conflict.ask(result.existing.filename, 'upload'))) {
          notes.push(`${file.name}: ${tc('cancelled')}`);
          continue;
        }
        result = await uploadFile(locale, file, {
          purpose: 'knowledge',
          access: accessBody(access),
          replaceDocumentId: result.existing.id,
        });
        if (result.ok && (result.document.status === 'ready' || result.document.status === 'no_text')) {
          notes.push(`${file.name}: ${tc('replaced')}`);
        }
      }
      if (!result.ok) {
        problems.push(
          `${file.name}: ${tf.has(`reject_${result.code}`) ? tf(`reject_${result.code}`) : result.title}`,
        );
        continue;
      }
      if (result.document.status === 'ready') added += 1;
    }
    setBusy(false);
    if (added > 0) notes.push(t('addStarted'));
    if (problems.length) setMessage({ kind: 'error', text: [...problems, ...notes].join(' · ') });
    else if (notes.length) setMessage({ kind: 'success', text: notes.join(' · ') });
    await load();
  }

  async function saveAccess() {
    if (!editing) return;
    if (!accessComplete(editing.access)) {
      setMessage({ kind: 'error', text: ta('chooseAgent') });
      return;
    }
    const res = await api<{ kbItemsUpdated: number }>(locale, `/documents/${editing.id}/access`, {
      method: 'PUT',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: accessBody(editing.access),
    });
    if (res.ok) {
      setEditing(null);
      setMessage({ kind: 'success', text: t('accessSaved', { count: res.data.kbItemsUpdated }) });
      await load();
    } else setMessage({ kind: 'error', text: res.problem.title });
  }

  async function remove(id: string) {
    if (!window.confirm(t('deleteConfirm'))) return;
    const res = await api(locale, `/documents/${id}`, { method: 'DELETE' });
    setMessage(res.ok ? { kind: 'success', text: t('deleted') } : { kind: 'error', text: res.problem.title });
    await load();
  }

  async function restore(id: string) {
    let res = await api(locale, `/trash/document/${id}/restore`, { method: 'POST' });
    // RULE-077: the name is now used by a live file; Replace moves that one (file only) to the Trash.
    if (!res.ok && res.problem.code === 'DOCUMENT_NAME_EXISTS' && res.problem.existingDocument) {
      if (!(await conflict.ask(res.problem.existingDocument.filename, 'restore'))) {
        setMessage({ kind: 'success', text: tc('cancelled') });
        return;
      }
      res = await api(locale, `/trash/document/${id}/restore?replace=true`, { method: 'POST' });
    }
    setMessage(
      res.ok ? { kind: 'success', text: t('restored') } : { kind: 'error', text: res.problem.title },
    );
    await load();
  }

  return (
    <section aria-labelledby={`${ids}-files`}>
      <h2 id={`${ids}-files`} className="sr-only">
        {t('title')}
      </h2>
      <p className="text-sm text-slate-700">{t('intro')}</p>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="text-lg font-semibold">{t('addTitle')}</h3>
        <AccessPicker agents={agents} value={access} onChange={setAccess} testId="upload-access" />
        <div className="mt-3">
          <label className="inline-block cursor-pointer rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 focus-within:outline">
            {t('add')}
            <input
              {...nonCredentialInputProps}
              type="file"
              multiple
              accept={ACCEPT}
              className="sr-only"
              disabled={busy}
              data-testid="upload-knowledge"
              onChange={(e) => {
                void upload(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-slate-600">{tf('attachHint')}</p>
        {busy ? (
          <p role="status" className="mt-2 text-sm">
            {t('uploading')}
          </p>
        ) : null}
      </div>

      <section aria-labelledby={`${ids}-list`} className="mt-6">
        <h3 id={`${ids}-list`} className="text-lg font-semibold">
          {t('listTitle')}
        </h3>
        {docs.length === 0 ? <p className="mt-1 text-sm text-slate-700">{t('empty')}</p> : null}
        <ul className="mt-2 space-y-2" data-testid="documents">
          {docs.map((d) => {
            const notYet = d.status === 'ready' && (d.kbItemCount ?? 0) === 0;
            const needsAgents = d.access?.scope === 'agents' && (d.access.agentIds?.length ?? 0) === 0;
            return (
              <li key={d.id} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <bdi className="min-w-0 break-all font-medium">{d.filename}</bdi>
                  <FileStatus
                    status={d.status}
                    rejectionReason={d.rejectionReason}
                    noTextReason={d.noTextReason}
                  />
                </div>
                <p className="mt-1 flex flex-wrap gap-2 text-xs text-slate-700">
                  <bdi>{format.dateTime(new Date(d.createdAt), { dateStyle: 'medium' })}</bdi>
                  {d.pageCount ? <span>{t('pages', { count: d.pageCount })}</span> : null}
                  <span data-testid="file-access" className={needsAgents ? 'font-medium text-amber-900' : ''}>
                    {t('usedBy', { agents: accessLabel(d.access) })}
                  </span>
                  <span data-testid="file-items">{t('itemCount', { count: d.kbItemCount ?? 0 })}</span>
                  {notYet ? <span className="font-medium text-amber-900">{t('notAddedYet')}</span> : null}
                </p>
                {editing?.id === d.id ? (
                  <div className="mt-2 rounded-md bg-slate-50 p-2">
                    <AccessPicker
                      agents={agents}
                      value={editing.access}
                      onChange={(value) => setEditing({ id: d.id, access: value })}
                      testId="file-access-picker"
                    />
                    <p className="mt-1 text-xs text-slate-700">{t('accessHint')}</p>
                    <div className="mt-2 flex gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => void saveAccess()}
                        data-testid="save-access"
                        className="rounded-md bg-brand-700 px-3 py-1 font-semibold text-white"
                      >
                        {t('save')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        className="rounded-md border border-slate-300 px-3 py-1"
                      >
                        {t('cancel')}
                      </button>
                    </div>
                  </div>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  {notYet && !needsAgents ? (
                    <button
                      type="button"
                      onClick={() => void addToKnowledge(d.id)}
                      disabled={addingIds.has(d.id)}
                      aria-busy={addingIds.has(d.id)}
                      data-testid="add-to-kb"
                      className="rounded-md border border-slate-300 px-2 py-0.5 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {t('addToKnowledge')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        id: d.id,
                        access: d.access ?? { scope: 'shared' },
                      })
                    }
                    data-testid="change-access"
                    className="rounded-md border border-slate-300 px-2 py-0.5"
                  >
                    {needsAgents ? ta('chooseAgentsAction') : t('changeAgents')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(d.id)}
                    className="rounded-md border border-red-300 px-2 py-0.5 text-red-800"
                  >
                    {t('delete')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby={`${ids}-trash`} className="mt-6">
        <h3 id={`${ids}-trash`} className="text-lg font-semibold">
          {t('trashTitle')}
        </h3>
        {trash.length === 0 ? <p className="mt-1 text-sm text-slate-700">{t('trashEmpty')}</p> : null}
        <ul className="mt-2 space-y-2" data-testid="documents-trash">
          {trash.map((x) => (
            <li
              key={x.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm"
            >
              <bdi className="min-w-0 break-all">{x.title}</bdi>
              <span className="text-xs text-slate-700">
                {t.rich('purgeOn', {
                  date: format.dateTime(new Date(x.purgeAt), { dateStyle: 'medium' }),
                  bdi: (chunks) => <bdi>{chunks}</bdi>,
                })}
              </span>
              <button
                type="button"
                onClick={() => void restore(x.id)}
                className="rounded-md border border-slate-300 px-3 py-1"
              >
                {t('restore')}
              </button>
            </li>
          ))}
        </ul>
      </section>
      {notice.dialog}
      {conflict.dialog}
    </section>
  );
}
