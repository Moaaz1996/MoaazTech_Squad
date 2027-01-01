'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import type { Rows } from '@/lib/rows';

import { api } from './api-client';
import { nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { useNameConflict } from './name-conflict-dialog';
import { buttonClasses } from './ui/button';
import { chipClasses } from './ui/chip';
import { CARD, PageHeader, SECTION_TITLE } from './ui/card';
import { useConfirm } from './ui/dialog';
import { CHECK } from './ui/field';
import { useFormMessage, useToast } from './ui/toast';
import { EmptyState } from './ui/empty-state';
import { Icon } from './ui/icons';
import { Pagination, type PagingView } from './ui/pagination';
import { useAddress } from './ui/use-address';
import { useRows } from './ui/use-rows';
import { deleteFromTrash, readTrash } from './trash-delete';

export interface TrashItemView {
  type: 'thread' | 'kb_item' | 'document' | 'note' | 'task' | 'meeting' | 'report';
  id: string;
  title: string;
  trashedAt: string;
  purgeAt: string;
}

type NotRestoredStatus = 'not_found' | 'gone' | 'name_exists' | 'conflict';

interface BulkRestoreResultView {
  restored: number;
  results: { type: TrashItemView['type']; id: string; status: 'restored' | NotRestoredStatus }[];
}

const keyOf = (item: { type: string; id: string }) => `${item.type}:${item.id}`;

/**
 * The Trash for every item type (API-106, API-107, API-039; RULE-008, RULE-064): what was deleted in the last
 * 30 days, with the date it is deleted for good, and Restore. CR-012 (FR-107, RULE-082, design-system.md §8.3): tick
 * boxes, "Select all on this page" and "Restore selected" (API-115); items that could not come back stay
 * ticked and are listed with the reason. CR-038 (RULE-181): "Delete" for one item after a question. CR-040 (RULE-183, API-276): "Delete
 * selected" and "Empty Trash", sent in groups; what fails stays in the list and is named. CR-045 (RULE-196): `knowledge` is the tab Trash
 * of the page Knowledge, with its files and items only.
 */
export function TrashList({
  initial,
  paging: initialPaging,
  rows: initialRows,
  knowledge = false,
  timeZone,
}: {
  initial: TrashItemView[];
  paging: PagingView | null;
  rows: Rows;
  knowledge?: boolean;
  timeZone: string;
}) {
  const t = useTranslations('trash');
  const locale = useLocale() as Locale;
  const [items, setItems] = useState(initial);
  const [paging, setPaging] = useState(initialPaging);
  const [, go] = useAddress();
  const [rows, setRows] = useRows(knowledge ? 'knowledge-trash' : 'trash', initialRows);
  const kind = knowledge ? 'knowledge' : undefined;
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [failures, setFailures] = useState<{ item: TrashItemView; status: NotRestoredStatus }[]>([]);
  const [busy, setBusy] = useState(false);
  const [notDeleted, setNotDeleted] = useState<TrashItemView[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const toast = useToast();
  const conflict = useNameConflict();
  const [confirm, confirmElement] = useConfirm();
  const tc = useTranslations('nameConflict');
  const format = new Intl.DateTimeFormat(intlLocaleOf(locale), { dateStyle: 'medium', timeZone });
  const selectAllRef = useRef<HTMLInputElement>(null);

  const titleOf = (item: TrashItemView) =>
    item.type === 'report'
      ? new Intl.DateTimeFormat(intlLocaleOf(locale), { dateStyle: 'long', timeZone: 'UTC' }).format(
          new Date(`${item.title}T00:00:00Z`),
        )
      : item.title;
  const label = (item: TrashItemView) =>
    item.type === 'report' ? `${t('type_report')}, ${titleOf(item)}` : item.title || t(`type_${item.type}`);
  const allSelected = items.length > 0 && items.every((i) => selected.has(keyOf(i)));
  const someSelected = selected.size > 0 && !allSelected;

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected;
  }, [someSelected]);

  function toggle(item: TrashItemView, on: boolean) {
    setSelected((set) => {
      const next = new Set(set);
      if (on) next.add(keyOf(item));
      else next.delete(keyOf(item));
      return next;
    });
  }

  function removeItems(keys: ReadonlySet<string>) {
    setItems((list) => list.filter((i) => !keys.has(keyOf(i))));
    setSelected((set) => new Set([...set].filter((k) => !keys.has(k))));
    setFailures((list) => list.filter((f) => !keys.has(keyOf(f.item))));
    setNotDeleted((list) => list.filter((i) => !keys.has(keyOf(i))));
  }

  async function restore(item: TrashItemView) {
    const path =
      item.type === 'thread' ? `/threads/${item.id}/restore` : `/trash/${item.type}/${item.id}/restore`;
    let res = await api(locale, path, { method: 'POST' });
    // ENH-005: a document whose name is now used by a live document; Replace moves that one to the Trash.
    if (!res.ok && res.problem.code === 'DOCUMENT_NAME_EXISTS' && res.problem.existingDocument) {
      if (!(await conflict.ask(res.problem.existingDocument.filename, 'restore'))) {
        return setMessage({ kind: 'success', text: tc('cancelled') });
      }
      res = await api(locale, `${path}?replace=true`, { method: 'POST' });
    }
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    removeItems(new Set([keyOf(item)]));
    await show();
    setMessage({ kind: 'success', text: t('restored', { title: label(item) }) });
  }

  /** API-274: an item that is no longer in the Trash leaves the list too (EC-365); after another error it stays (EC-366). */
  async function deleteForGood(item: TrashItemView) {
    const title = label(item);
    const sure = await confirm({
      title: t('deleteTitle'),
      description: t.rich('deleteQuestion', { item: () => <bdi className="font-medium">{title}</bdi> }),
      confirmLabel: t('delete'),
    });
    if (!sure) return;
    setBusy(true);
    const res = await api(locale, `/trash/${item.type}/${item.id}`, { method: 'DELETE' });
    setBusy(false);
    const gone = !res.ok && res.problem.code === 'NOT_FOUND';
    if (res.ok || gone) {
      removeItems(new Set([keyOf(item)]));
      await show();
    }
    if (res.ok) setMessage({ kind: 'success', text: t('deleted', { title }) });
    else {
      const other = res.problem.code === 'SERVICE_UNAVAILABLE' ? t('deleteFailed') : res.problem.title;
      setMessage({ kind: 'error', text: gone ? t('deleteGone', { title }) : other });
    }
  }

  /** RULE-188: one numbered page; without a number the page that is open, as it is now (EC-377: or the last one that exists). */
  async function show(page = paging?.page ?? 1, limit = rows) {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (kind) query.set('type', kind);
    const res = await api<{ items: TrashItemView[]; paging: PagingView }>(
      locale,
      `/trash?${query.toString()}`,
    );
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setItems(res.data.items);
    setPaging(res.data.paging);
    setSelected(new Set());
    go({ page: res.data.paging.page > 1 ? String(res.data.paging.page) : null, rows: null });
  }

  /** An item that is no longer in the Trash leaves the list (EC-370); a failed one stays and is named (EC-371). */
  async function deleteAll(chosen: TrashItemView[]) {
    setBusy(true);
    setMessage(null);
    setFailures([]);
    setNotDeleted([]);
    const { deleted, failed, error } = await deleteFromTrash(locale, chosen, (done) => {
      if (done > 0) setProgress({ done, total: chosen.length });
    });
    await show();
    setBusy(false);
    setProgress(null);
    setNotDeleted(failed);
    if (error) setMessage({ kind: 'error', text: error });
    if (deleted > 0 || (!error && failed.length === 0)) toast(t('deletedMany', { count: deleted }));
  }

  async function deleteSelected() {
    const chosen = items.filter((i) => selected.has(keyOf(i)));
    const sure = await confirm({
      title: t('deleteManyTitle', { count: chosen.length }),
      description: t('deleteManyQuestion'),
      confirmLabel: t('delete'),
    });
    if (sure) await deleteAll(chosen);
  }

  /** RULE-183: everything that is in the Trash when the question is shown, also what this page does not show yet. */
  async function emptyTrash() {
    setBusy(true);
    const all = await readTrash<TrashItemView>(locale, kind);
    setBusy(false);
    if (all.error) return setMessage({ kind: 'error', text: all.error });
    if (all.items.length === 0) return show();
    const sure = await confirm({
      title: t('emptyTitle'),
      description: t(knowledge ? 'emptyKnowledgeQuestion' : 'emptyQuestion', { count: all.items.length }),
      confirmLabel: t('emptyTrash'),
    });
    if (sure) await deleteAll(all.items);
  }

  async function restoreSelected() {
    const chosen = items.filter((i) => selected.has(keyOf(i)));
    if (chosen.length === 0) return;
    setBusy(true);
    setNotDeleted([]);
    const res = await api<BulkRestoreResultView>(locale, '/trash/restore', {
      method: 'POST',
      body: { items: chosen.map(({ type, id }) => ({ type, id })) },
    });
    setBusy(false);
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setMessage(null);
    const byKey = new Map(chosen.map((i) => [keyOf(i), i]));
    const restored = new Set(res.data.results.filter((r) => r.status === 'restored').map(keyOf));
    removeItems(restored);
    setFailures(
      res.data.results.flatMap((r) => {
        const item = byKey.get(keyOf(r));
        return r.status !== 'restored' && item ? [{ item, status: r.status }] : [];
      }),
    );
    if (res.data.restored > 0) toast(t('restoredMany', { count: res.data.restored }));
    if (restored.size === items.length) await show(); // what comes after this page
  }

  const emptyButton =
    items.length > 0 ? (
      <button
        type="button"
        className={`${buttonClasses('danger', 'sm')} disabled:cursor-not-allowed disabled:opacity-60`}
        disabled={busy}
        onClick={() => void emptyTrash()}
      >
        <Icon name="trash" size={16} />
        {t('emptyTrash')}
      </button>
    ) : null;

  return (
    <>
      {knowledge ? (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className={SECTION_TITLE}>{t('title')}</h2>
            <p className="mt-1 max-w-prose text-sm text-mute">{t('knowledgeIntro')}</p>
          </div>
          {emptyButton}
        </div>
      ) : (
        <PageHeader title={t('title')} subtitle={t('intro')} action={emptyButton} />
      )}
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      {items.length === 0 ? (
        <EmptyState icon="archive">{t('empty')}</EmptyState>
      ) : (
        <>
          <div
            className={`${CARD} mt-6 flex flex-wrap items-center justify-between gap-3 px-4 py-3`}
            data-testid="trash-selection-bar"
          >
            <label className="flex items-center gap-3 text-sm font-medium">
              <input
                {...nonCredentialInputProps}
                ref={selectAllRef}
                type="checkbox"
                className={CHECK}
                checked={allSelected}
                onChange={(e) => setSelected(e.target.checked ? new Set(items.map(keyOf)) : new Set())}
              />
              {t('selectAll')}
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <span
                className="text-sm text-mute tabular-nums"
                aria-live="polite"
                data-testid="selected-count"
              >
                {progress ? t('deleting', progress) : t('selectedCount', { count: selected.size })}
              </span>
              <button
                type="button"
                className={`${buttonClasses('primary', 'sm')} disabled:cursor-not-allowed disabled:opacity-60`}
                disabled={selected.size === 0 || busy}
                onClick={() => void restoreSelected()}
              >
                <Icon name="restore" size={16} />
                {t('restoreSelected', { count: selected.size })}
              </button>
              <button
                type="button"
                className={`${buttonClasses('danger', 'sm')} disabled:cursor-not-allowed disabled:opacity-60`}
                disabled={selected.size === 0 || busy}
                onClick={() => void deleteSelected()}
              >
                <Icon name="trash" size={16} />
                {t('deleteSelected', { count: selected.size })}
              </button>
            </div>
          </div>
          {failures.length > 0 ? (
            <div
              role="alert"
              className="mt-3 rounded-control bg-err-bg p-3 text-sm text-err"
              data-testid="not-restored"
            >
              <p className="font-semibold">{t('notRestoredTitle')}</p>
              <ul className="mt-1 list-disc space-y-1 ps-5">
                {failures.map(({ item, status }) => (
                  <li key={keyOf(item)}>
                    <bdi className="font-medium">{label(item)}</bdi>: {t(`reason_${status}`)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {notDeleted.length > 0 ? (
            <div
              role="alert"
              className="mt-3 rounded-control bg-err-bg p-3 text-sm text-err"
              data-testid="not-deleted"
            >
              <p className="font-semibold">{t('notDeletedTitle')}</p>
              <ul className="mt-1 list-disc space-y-1 ps-5">
                {notDeleted.map((item) => (
                  <li key={keyOf(item)}>
                    <bdi className="font-medium">{label(item)}</bdi>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <ul className="mt-3 space-y-2" data-testid="trash-list">
            {items.map((item) => {
              const checked = selected.has(keyOf(item));
              const checkboxId = `trash-select-${item.type}-${item.id}`;
              return (
                <li
                  key={keyOf(item)}
                  className={`${CARD} flex flex-wrap items-center gap-3 px-4 py-3 transition-shadow duration-200 hover:shadow-pop ${
                    checked ? 'ring-2 ring-accent' : ''
                  }`}
                >
                  <input
                    {...nonCredentialInputProps}
                    id={checkboxId}
                    type="checkbox"
                    className={CHECK}
                    checked={checked}
                    aria-label={t('selectItem', { title: label(item) })}
                    onChange={(e) => toggle(item, e.target.checked)}
                  />
                  <span className={chipClasses('neutral')}>{t(`type_${item.type}`)}</span>
                  <bdi className="min-w-0 flex-1 break-words font-medium">{titleOf(item) || '—'}</bdi>
                  <span className="text-sm text-mute tabular-nums">
                    {t('purgeOn')} <bdi>{format.format(new Date(item.purgeAt))}</bdi>
                  </span>
                  <button
                    type="button"
                    className={buttonClasses('secondary', 'sm')}
                    disabled={busy}
                    onClick={() => void restore(item)}
                    aria-label={t('restoreItem', { title: label(item) })}
                  >
                    <Icon name="restore" size={16} />
                    {t('restore')}
                  </button>
                  <button
                    type="button"
                    className={buttonClasses('danger', 'sm')}
                    disabled={busy}
                    onClick={() => void deleteForGood(item)}
                    aria-label={t('deleteItem', { title: label(item) })}
                  >
                    <Icon name="trash" size={16} />
                    {t('delete')}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {paging && paging.total > 0 ? (
        <p className="mt-4 text-center text-sm text-mute" data-testid="list-total">
          {t('total', { count: paging.total })}
        </p>
      ) : null}
      <Pagination
        paging={paging}
        label={t('pagesLabel')}
        busy={busy}
        onPage={(to) => void show(to)}
        rows={rows}
        onRows={(next, to) => {
          setRows(next);
          void show(to, next);
        }}
      />
      {conflict.dialog}
      {confirmElement}
    </>
  );
}
