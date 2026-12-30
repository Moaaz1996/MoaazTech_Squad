'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { AccessPicker, accessBody, accessComplete } from './access-picker';
import { api } from './api-client';
import { useCloudFiles, type CloudFile, type CloudFiles } from './cloud-files';
import { FileStatus } from './file-status';
import {
  ACCEPT,
  MAX_FILES,
  precheck,
  refreshFile,
  uploadFile,
  type DocumentView,
  type KnowledgeAccessView,
} from './file-upload';
import { FormMessage } from './form-message';
import { nonCredentialInputProps } from './form-fields';
import type { KbAgentChoice } from './kb-manager';
import {
  ONLY_ME,
  SharingChip,
  SharingDialog,
  SharingPicker,
  saveSharing,
  sharingComplete,
  type SharingView,
  type Team,
} from './knowledge-sharing';
import { useNameConflict } from './name-conflict-dialog';
import { Button, buttonClasses } from './ui/button';
import { CARD, SectionTitle } from './ui/card';
import { chipClasses } from './ui/chip';
import { useConfirm } from './ui/dialog';
import { EmptyState } from './ui/empty-state';
import { Icon } from './ui/icons';
import { SkeletonList } from './ui/skeleton';
import { useToast, useUndo } from './ui/toast';
import { useUploadNotice, type UploadNoticeInfo } from './upload-notice';

interface TrashView {
  type: string;
  id: string;
  title: string;
  purgeAt: string;
}

/** Same file name as the API compares it (RULE-077: NFC, trimmed, ignoring letter case). */
const sameName = (a: string, b: string) =>
  a.normalize('NFC').trim().toLowerCase() === b.normalize('NFC').trim().toLowerCase();

/**
 * Knowledge → Files (CR-009; US-058, US-059, US-060; FR-049, FR-095, FR-096, FR-097): one "Add knowledge file"
 * action with the agent-access picker (default all agents). A ready file is added to knowledge by itself
 * (RULE-074); the list shows each file's agents and its number of items, lets the owner change the agents
 * (RULE-076) or delete the file (its items stay, RULE-064), and keeps the files' Trash. A name already used by a
 * live file asks Replace or Cancel (RULE-077). Chat attachments are never listed here.
 */
export function KnowledgeFiles({
  agents,
  team = null,
  uploadNotice,
  cloud,
}: {
  agents: KbAgentChoice[];
  team?: Team;
  uploadNotice: UploadNoticeInfo | null;
  cloud: CloudFiles;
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
  const [loaded, setLoaded] = useState(false);
  const [confirmAction, confirmElement] = useConfirm();
  const toast = useToast();
  const undo = useUndo();
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [access, setAccess] = useState<KnowledgeAccessView>({ scope: 'shared' });
  const [sharing, setSharing] = useState<SharingView>(ONLY_ME);
  const [sharingOf, setSharingOf] = useState<DocumentView | null>(null);
  const ts = useTranslations('sharing');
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
        setLoaded(true);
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

  /** EC-312: only for agents that this person cannot use any more. */
  const isGone = (d: DocumentView) =>
    d.access?.scope === 'agents' &&
    (d.access.agentIds?.length ?? 0) > 0 &&
    !d.access.agentIds?.some((id) => agents.some((a) => a.id === id && a.available !== false));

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
      if (res.ok) {
        setMessage(null);
        toast(t('addStarted'));
      } else setMessage({ kind: 'error', text: res.problem.title });
    } finally {
      adding.current.delete(id);
      setAddingIds(new Set(adding.current));
    }
  }

  const cloudFiles = useCloudFiles({
    cloud,
    place: 'knowledge',
    size: 'md',
    disabled: busy,
    onChosen: (files) => void addFiles(files),
  });

  /** API-264 (EC-295): the copy stays as it is when the original cannot be read. */
  async function newest(d: DocumentView) {
    setBusy(true);
    setMessage(null);
    const result = await refreshFile(locale, d.id);
    setBusy(false);
    if (!result.ok) setMessage({ kind: 'error', text: result.title });
    else if (result.duplicate) toast(t('alreadyNewest', { name: d.filename }));
    else if (result.document.status === 'ready' || result.document.status === 'no_text')
      toast(t('refreshed', { name: d.filename }));
    else setMessage({ kind: 'error', text: t('notRefreshed', { name: d.filename }) });
    await load();
  }

  const upload = (files: FileList | null) =>
    addFiles(
      [...(files ?? [])].map((file) => ({
        name: file.name,
        problem: precheck(file),
        send: (target) => uploadFile(locale, file, target),
      })),
    );

  async function addFiles(picked: (CloudFile & { problem?: string | null })[]) {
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
    if (!sharingComplete(sharing)) {
      setMessage({ kind: 'error', text: ts('chooseMember') });
      return;
    }
    if (!(await notice.ensure())) return;
    setBusy(true);
    const problems: string[] = [];
    const notes: string[] = [];
    let added = 0;
    for (const file of picked) {
      if (file.problem) {
        problems.push(`${file.name}: ${tf(`reject_${file.problem}`)}`);
        continue;
      }
      let result = await file.send({ purpose: 'knowledge', access: accessBody(access) });
      // RULE-077 (ENH-005): one live knowledge file per name; the owner chooses Replace or Cancel.
      if (!result.ok && result.code === 'DOCUMENT_NAME_EXISTS' && result.existing) {
        if (!(await conflict.ask(result.existing.filename, 'upload'))) {
          notes.push(`${file.name}: ${tc('cancelled')}`);
          continue;
        }
        const { id: replaceId, filename } = result.existing;
        result = await file.send({
          purpose: 'knowledge',
          access: accessBody(access),
          replaceDocumentId: replaceId,
        });
        if (result.ok && result.duplicate) {
          // CR-014: nothing was uploaded or read again. EC-087: the same file; EC-089: a stored copy from the Trash
          // under the new name (the generic Replace message); EC-088: the content is another live file's.
          if (result.document.id === replaceId) {
            notes.push(t('replacedIdentical', { name: result.document.filename }));
          } else if (sameName(result.document.filename, filename)) {
            notes.push(`${file.name}: ${tc('replaced')}`);
          } else {
            notes.push(t('contentInOtherFile', { name: result.document.filename }));
          }
          continue;
        }
        if (result.ok && (result.document.status === 'ready' || result.document.status === 'no_text')) {
          notes.push(`${file.name}: ${tc('replaced')}`);
        }
      } else if (result.ok && result.duplicate) {
        // EC-023: the same content is already stored under another name; nothing new was added.
        notes.push(t('alreadyInKnowledge', { name: result.document.filename }));
        continue;
      }
      if (!result.ok) {
        problems.push(
          `${file.name}: ${tf.has(`reject_${result.code}`) ? tf(`reject_${result.code}`) : result.title}`,
        );
        continue;
      }
      if (team && sharing.scope !== 'private') {
        const shared = await saveSharing(locale, 'file', result.document.id, sharing);
        if (!shared.ok) problems.push(ts('notShared', { name: file.name, reason: shared.problem.title }));
      }
      if (result.document.status === 'ready') added += 1;
    }
    setBusy(false);
    setSharing(ONLY_ME);
    if (added > 0) notes.push(t('addStarted'));
    if (problems.length) setMessage({ kind: 'error', text: [...problems, ...notes].join(' · ') });
    else if (notes.length) {
      setMessage(null);
      toast(notes.join(' · '));
    }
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
      setMessage(null);
      toast(t('accessSaved', { count: res.data.kbItemsUpdated }));
      await load();
    } else setMessage({ kind: 'error', text: res.problem.title });
  }

  async function remove(id: string) {
    const ok = await confirmAction({
      title: t('delete'),
      description: t('deleteConfirm'),
      confirmLabel: t('delete'),
    });
    if (!ok) return;
    const res = await api(locale, `/documents/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setMessage(null);
      // CR-012 (RULE-079): Undo restores the file (API-107), with Replace or Cancel when its name was taken (EC-080).
      undo({ text: t('deleted'), onUndo: () => restore(id) });
    } else setMessage({ kind: 'error', text: res.problem.title });
    await load();
  }

  async function restore(id: string) {
    let res = await api(locale, `/trash/document/${id}/restore`, { method: 'POST' });
    // RULE-077: the name is now used by a live file; Replace moves that one (file only) to the Trash.
    if (!res.ok && res.problem.code === 'DOCUMENT_NAME_EXISTS' && res.problem.existingDocument) {
      if (!(await conflict.ask(res.problem.existingDocument.filename, 'restore'))) {
        setMessage(null);
        toast(tc('cancelled'), 'info');
        return;
      }
      res = await api(locale, `/trash/document/${id}/restore?replace=true`, { method: 'POST' });
    }
    if (res.ok) {
      setMessage(null);
      toast(t('restored'));
    } else setMessage({ kind: 'error', text: res.problem.title });
    await load();
  }

  const ext = (name: string) => {
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(dot + 1, dot + 5).toUpperCase() : '';
  };

  return (
    <section aria-labelledby={`${ids}-files`}>
      <h2 id={`${ids}-files`} className="sr-only">
        {t('title')}
      </h2>
      <p className="text-sm text-mute">
        {t('intro')} {team ? ts('intro') : null}
      </p>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      <div className={`${CARD} mt-4 p-4 sm:p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[17px] font-semibold">{t('addTitle')}</h3>
            <p className="mt-0.5 text-xs text-mute">{tf('attachHint')}</p>
          </div>
          <label
            className={`${buttonClasses('primary', 'md')} cursor-pointer has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${busy ? 'pointer-events-none opacity-60' : ''}`}
          >
            <Icon name="plus" size={18} />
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
        {cloudFiles.button ? <div className="mt-3">{cloudFiles.button}</div> : null}
        <AccessPicker agents={agents} value={access} onChange={setAccess} testId="upload-access" />
        {team ? (
          <SharingPicker team={team} value={sharing} onChange={setSharing} testId="upload-sharing" />
        ) : null}
        {busy ? (
          <p role="status" className="mt-3 flex items-center gap-2 text-sm text-mute">
            <span
              aria-hidden="true"
              className="size-4 animate-spin rounded-full border-2 border-accent border-t-transparent"
            />
            {t('uploading')}
          </p>
        ) : null}
      </div>

      <section aria-labelledby={`${ids}-list`} className="mt-8" aria-busy={!loaded}>
        <SectionTitle id={`${ids}-list`}>{t('listTitle')}</SectionTitle>
        {!loaded ? (
          <div className="mt-3">
            <SkeletonList rows={3} />
          </div>
        ) : docs.length === 0 ? (
          <EmptyState icon="knowledge">{t('empty')}</EmptyState>
        ) : null}
        <ul className="mt-3 space-y-2" data-testid="documents">
          {docs.map((d) => {
            const notYet = d.status === 'ready' && (d.kbItemCount ?? 0) === 0;
            const needsAgents = d.access?.scope === 'agents' && (d.access.agentIds?.length ?? 0) === 0;
            return (
              <li
                key={d.id}
                className="rounded-card border border-line bg-surface p-3 text-sm shadow-card transition-colors duration-200 hover:border-accent/50 sm:p-4"
              >
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-accent-soft font-display text-[10.5px] font-bold text-accent-ink"
                  >
                    {ext(d.filename) || <Icon name="file" size={18} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <bdi className="min-w-0 font-medium break-all">{d.filename}</bdi>
                      <FileStatus
                        status={d.status}
                        rejectionReason={d.rejectionReason}
                        noTextReason={d.noTextReason}
                      />
                    </div>
                    <p className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-mute">
                      <bdi>{format.dateTime(new Date(d.createdAt), { dateStyle: 'medium' })}</bdi>
                      {d.pageCount ? <span>· {t('pages', { count: d.pageCount })}</span> : null}
                      <span data-testid="file-access" className={needsAgents ? 'font-medium text-warn' : ''}>
                        · {t('usedBy', { agents: accessLabel(d.access) })}
                      </span>
                      <span data-testid="file-items">{t('itemCount', { count: d.kbItemCount ?? 0 })}</span>
                      <SharingChip rights={d} />
                      {d.source ? <span>· {t(`from_${d.source}`)}</span> : null}
                      {isGone(d) ? <span className={chipClasses('warn')}>{ts('gone')}</span> : null}
                      {notYet ? <span className={chipClasses('warn')}>{t('notAddedYet')}</span> : null}
                    </p>
                  </div>
                </div>
                {editing?.id === d.id ? (
                  <div className="mt-3 animate-card-in rounded-control border border-line bg-surface-2 p-3">
                    <AccessPicker
                      agents={agents}
                      value={editing.access}
                      onChange={(value) => setEditing({ id: d.id, access: value })}
                      testId="file-access-picker"
                    />
                    <p className="mt-1 text-xs text-mute">{t('accessHint')}</p>
                    <div className="mt-3 flex gap-2">
                      <Button size="xs" onClick={() => void saveAccess()} data-testid="save-access">
                        {t('save')}
                      </Button>
                      <Button size="xs" variant="secondary" onClick={() => setEditing(null)}>
                        {t('cancel')}
                      </Button>
                    </div>
                  </div>
                ) : null}
                {d.canEdit || d.canDelete ? (
                  <div className="mt-3 flex flex-wrap gap-2 sm:ps-[3.25rem]">
                    {d.canEdit && notYet && !needsAgents ? (
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => void addToKnowledge(d.id)}
                        disabled={addingIds.has(d.id)}
                        aria-busy={addingIds.has(d.id)}
                        data-testid="add-to-kb"
                      >
                        <Icon name="plus" size={14} />
                        {t('addToKnowledge')}
                      </Button>
                    ) : null}
                    {d.canEdit ? (
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() =>
                          setEditing({
                            id: d.id,
                            access: d.access ?? { scope: 'shared' },
                          })
                        }
                        data-testid="change-access"
                      >
                        <Icon name="agents" size={14} />
                        {needsAgents ? ta('chooseAgentsAction') : t('changeAgents')}
                      </Button>
                    ) : null}
                    {d.source ? (
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void newest(d)}
                        aria-label={`${t('getNewest')}: ${d.filename}`}
                      >
                        <Icon name="restore" size={14} />
                        {t('getNewest')}
                      </Button>
                    ) : null}
                    {team ? (
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => setSharingOf(d)}
                        data-testid="share"
                      >
                        {d.canEdit ? ts(d.sharing?.scope === 'private' ? 'share' : 'change') : ts('stop')}
                      </Button>
                    ) : null}
                    <Button size="xs" variant="danger" onClick={() => void remove(d.id)}>
                      <Icon name="trash" size={14} />
                      {t('delete')}
                    </Button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby={`${ids}-trash`} className="mt-8">
        <SectionTitle id={`${ids}-trash`}>{t('trashTitle')}</SectionTitle>
        {loaded && trash.length === 0 ? <p className="mt-2 text-sm text-mute">{t('trashEmpty')}</p> : null}
        <ul className="mt-3 space-y-2" data-testid="documents-trash">
          {trash.map((x) => (
            <li
              key={x.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-dashed border-line bg-surface p-3 text-sm"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Icon name="file" size={18} className="text-mute" />
                <bdi className="min-w-0 break-all">{x.title}</bdi>
              </span>
              <span className="text-xs text-mute">
                {t.rich('purgeOn', {
                  date: format.dateTime(new Date(x.purgeAt), { dateStyle: 'medium' }),
                  bdi: (chunks) => <bdi>{chunks}</bdi>,
                })}
              </span>
              <Button size="xs" variant="secondary" onClick={() => void restore(x.id)}>
                <Icon name="restore" size={14} />
                {t('restore')}
              </Button>
            </li>
          ))}
        </ul>
      </section>
      {notice.dialog}
      {conflict.dialog}
      {cloudFiles.dialog}
      {confirmElement}
      {sharingOf && team ? (
        <SharingDialog
          target={{ kind: 'file', id: sharingOf.id, name: sharingOf.filename, rights: sharingOf }}
          team={team}
          onClose={() => setSharingOf(null)}
          onSaved={() => {
            setSharingOf(null);
            setMessage(null);
            toast(ts('saved'));
            void load();
          }}
        />
      ) : null}
    </section>
  );
}
