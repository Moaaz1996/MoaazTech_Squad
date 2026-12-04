'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FileStatus } from './file-status';
import { ACCEPT, MAX_FILES, precheck, uploadFile, type DocumentView } from './file-upload';
import { FormMessage } from './form-message';
import type { KbAgentChoice } from './kb-manager';
import { useNameConflict } from './name-conflict-dialog';
import { useUploadNotice, type UploadNoticeInfo } from './upload-notice';
import { nonCredentialInputProps } from './form-fields';

interface TrashView {
  type: string;
  id: string;
  title: string;
  purgeAt: string;
}

/**
 * Documents (US-019, US-046, FR-014, FR-049): upload files as knowledge (one agent or all) or just store them,
 * see their checks and text status, add a ready document to the Knowledge Base, Trash and restore.
 */
export function DocumentsManager({
  agents,
  uploadNotice,
}: {
  agents: KbAgentChoice[];
  uploadNotice: UploadNoticeInfo | null;
}) {
  const t = useTranslations('documents');
  const tf = useTranslations('files');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const ids = useId();
  const notice = useUploadNotice(uploadNotice);
  const conflict = useNameConflict();
  const tc = useTranslations('nameConflict');
  const [docs, setDocs] = useState<DocumentView[]>([]);
  const [trash, setTrash] = useState<TrashView[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [scope, setScope] = useState<'shared' | 'agents'>('shared');
  const [agentIds, setAgentIds] = useState<string[]>([]);
  // DEF-029: documents whose "add to knowledge" request is in flight. The ref blocks a second click before
  // React re-renders; the state disables the button.
  const adding = useRef(new Set<string>());
  const [addingIds, setAddingIds] = useState<ReadonlySet<string>>(new Set());

  const load = useCallback(
    () =>
      Promise.all([
        api<{ items: DocumentView[] }>(locale, '/documents?limit=100'),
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

  async function addToKb(id: string): Promise<boolean> {
    if (scope === 'agents' && agentIds.length === 0) {
      setMessage({ kind: 'error', text: t('chooseAgent') });
      return false;
    }
    if (adding.current.has(id)) return false;
    adding.current.add(id);
    setAddingIds(new Set(adding.current));
    try {
      const res = await api(locale, '/kb/items/from-document', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: { documentId: id, scope, ...(scope === 'agents' ? { agentIds } : {}) },
      });
      setMessage(
        res.ok ? { kind: 'success', text: t('addToKbStarted') } : { kind: 'error', text: res.problem.title },
      );
      return res.ok;
    } finally {
      adding.current.delete(id);
      setAddingIds(new Set(adding.current));
    }
  }

  async function upload(files: FileList | null, purpose: 'context' | 'knowledge') {
    const picked = [...(files ?? [])];
    setMessage(null);
    if (picked.length === 0) return;
    if (picked.length > MAX_FILES) {
      setMessage({ kind: 'error', text: tf('tooManyFiles') });
      return;
    }
    if (!(await notice.ensure())) return;
    setBusy(true);
    const problems: string[] = [];
    const notes: string[] = [];
    for (const file of picked) {
      const pre = precheck(file);
      if (pre) {
        problems.push(`${file.name}: ${tf(`reject_${pre}`)}`);
        continue;
      }
      let result = await uploadFile(locale, file, purpose);
      // ENH-005: one live document per file name; the owner chooses Replace or Cancel.
      if (!result.ok && result.code === 'DOCUMENT_NAME_EXISTS' && result.existing) {
        if (!(await conflict.ask(result.existing.filename, 'upload'))) {
          notes.push(`${file.name}: ${tc('cancelled')}`);
          continue;
        }
        result = await uploadFile(locale, file, purpose, result.existing.id);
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
      if (purpose === 'knowledge' && result.document.status === 'ready') await addToKb(result.document.id);
    }
    setBusy(false);
    if (problems.length) setMessage({ kind: 'error', text: [...problems, ...notes].join(' · ') });
    else if (notes.length) setMessage({ kind: 'success', text: notes.join(' · ') });
    await load();
  }

  async function remove(id: string) {
    if (!window.confirm(t('deleteConfirm'))) return;
    const res = await api(locale, `/documents/${id}`, { method: 'DELETE' });
    setMessage(res.ok ? { kind: 'success', text: t('deleted') } : { kind: 'error', text: res.problem.title });
    await load();
  }

  async function restore(id: string) {
    let res = await api(locale, `/trash/document/${id}/restore`, { method: 'POST' });
    // ENH-005: the name is now used by a live document; Replace moves that one to the Trash.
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
    <section aria-labelledby="documents-title">
      <h1 id="documents-title" className="text-2xl font-bold">
        {t('title')}
      </h1>
      <p className="mt-1 text-sm text-slate-700">{t('intro')}</p>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-semibold">{t('knowledgeTitle')}</h2>
        <div className="mt-2 flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor={`${ids}-scope`} className="block text-sm font-medium">
              {t('scopeLabel')}
            </label>
            <select
              {...nonCredentialInputProps}
              id={`${ids}-scope`}
              value={scope}
              onChange={(e) => setScope(e.target.value as 'shared' | 'agents')}
              className="mt-1 rounded-md border border-slate-300 px-3 py-2"
            >
              <option value="shared">{t('scopeShared')}</option>
              <option value="agents">{t('scopeAgents')}</option>
            </select>
          </div>
          {scope === 'agents' ? (
            <fieldset>
              <legend className="text-sm font-medium">{t('agentsLabel')}</legend>
              <div className="mt-1 flex flex-wrap gap-3">
                {agents.map((a) => (
                  <label key={a.id} className="flex items-center gap-1 text-sm">
                    <input
                      {...nonCredentialInputProps}
                      type="checkbox"
                      checked={agentIds.includes(a.id)}
                      onChange={(e) =>
                        setAgentIds((list) =>
                          e.target.checked ? [...list, a.id] : list.filter((x) => x !== a.id),
                        )
                      }
                    />{' '}
                    {locale === 'ar' ? a.nameAr : a.nameEn}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap gap-3">
          <label className="cursor-pointer rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600 focus-within:outline">
            {t('uploadKnowledge')}
            <input
              {...nonCredentialInputProps}
              type="file"
              multiple
              accept={ACCEPT}
              className="sr-only"
              disabled={busy}
              data-testid="upload-knowledge"
              onChange={(e) => {
                void upload(e.target.files, 'knowledge');
                e.target.value = '';
              }}
            />
          </label>
          <label className="cursor-pointer rounded-md border border-slate-300 bg-white px-4 py-2 font-medium hover:bg-slate-50 focus-within:outline">
            {t('uploadOnly')}
            <input
              {...nonCredentialInputProps}
              type="file"
              multiple
              accept={ACCEPT}
              className="sr-only"
              disabled={busy}
              data-testid="upload-only"
              onChange={(e) => {
                void upload(e.target.files, 'context');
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
        <h2 id={`${ids}-list`} className="text-lg font-semibold">
          {t('listTitle')}
        </h2>
        {docs.length === 0 ? <p className="mt-1 text-sm text-slate-700">{t('empty')}</p> : null}
        <ul className="mt-2 space-y-2" data-testid="documents">
          {docs.map((d) => (
            <li key={d.id} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <bdi className="min-w-0 break-all font-medium">{d.filename}</bdi>
                <FileStatus
                  status={d.status}
                  rejectionReason={d.rejectionReason}
                  noTextReason={d.noTextReason}
                />
              </div>
              <p className="mt-1 text-xs text-slate-700">
                {format.dateTime(new Date(d.createdAt), { dateStyle: 'medium' })}
                {d.pageCount ? ` · ${t('pages', { count: d.pageCount })}` : ''}
              </p>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                {d.status === 'ready' ? (
                  <button
                    type="button"
                    onClick={() => void addToKb(d.id)}
                    disabled={addingIds.has(d.id)}
                    aria-busy={addingIds.has(d.id)}
                    data-testid="add-to-kb"
                    className="rounded-md border border-slate-300 px-2 py-0.5 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {t('addToKb')}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void remove(d.id)}
                  className="rounded-md border border-red-300 px-2 py-0.5 text-red-800"
                >
                  {t('delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby={`${ids}-trash`} className="mt-6">
        <h2 id={`${ids}-trash`} className="text-lg font-semibold">
          {t('trashTitle')}
        </h2>
        {trash.length === 0 ? <p className="mt-1 text-sm text-slate-700">{t('trashEmpty')}</p> : null}
        <ul className="mt-2 space-y-2" data-testid="documents-trash">
          {trash.map((x) => (
            <li
              key={x.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm"
            >
              <bdi className="min-w-0 break-all">{x.title}</bdi>
              <span className="text-xs text-slate-700">
                {t('purgeOn', { date: format.dateTime(new Date(x.purgeAt), { dateStyle: 'medium' }) })}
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
