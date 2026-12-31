'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { useNameConflict } from './name-conflict-dialog';
import { buttonClasses } from './ui/button';
import { chipClasses } from './ui/chip';
import { CARD, PageHeader } from './ui/card';
import { useConfirm } from './ui/dialog';
import { CHECK } from './ui/field';
import { useFormMessage, useToast } from './ui/toast';
import { EmptyState } from './ui/empty-state';
import { Icon } from './ui/icons';

export interface TrashItemView {
  type: 'thread' | 'kb_item' | 'document' | 'note' | 'task' | 'meeting';
  id: string;
  title: string;
  trashedAt: string;
  purgeAt: string;
}

/** API-115 (CR-012, RULE-082): at most 50 items in one action. */
export const MAX_RESTORE_SELECTION = 50;

type NotRestoredStatus = 'not_found' | 'gone' | 'name_exists' | 'conflict';

interface BulkRestoreResultView {
  restored: number;
  results: { type: TrashItemView['type']; id: string; status: 'restored' | NotRestoredStatus }[];
}

const keyOf = (item: { type: string; id: string }) => `${item.type}:${item.id}`;

/**
 * The Trash for every item type (API-106, API-107, API-039; RULE-008, RULE-064): what was deleted in the last
 * 30 days, with the date it is deleted for good, and Restore. CR-012 (FR-107, RULE-082, design-system.md §8.3): tick
 * boxes, "Select all on this page" and "Restore selected" (API-115, up to 50); items that could not come back stay
 * ticked and are listed with the reason. CR-038 (RULE-181): "Delete for good" for one item after a question; never for several (D-8).
 */
export function TrashList({
  initial,
  nextCursor: initialCursor,
  timeZone,
}: {
  initial: TrashItemView[];
  nextCursor: string | null;
  timeZone: string;
}) {
  const t = useTranslations('trash');
  const locale = useLocale() as Locale;
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(initialCursor);
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [failures, setFailures] = useState<{ item: TrashItemView; status: NotRestoredStatus }[]>([]);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const toast = useToast();
  const conflict = useNameConflict();
  const [confirm, confirmElement] = useConfirm();
  const tc = useTranslations('nameConflict');
  const format = new Intl.DateTimeFormat(intlLocaleOf(locale), { dateStyle: 'medium', timeZone });
  const selectAllRef = useRef<HTMLInputElement>(null);

  const label = (item: TrashItemView) => item.title || t(`type_${item.type}`);
  // "This page" is the first 50 items shown (one Trash page, the most one action restores).
  const pageItems = items.slice(0, MAX_RESTORE_SELECTION);
  const allSelected = pageItems.length > 0 && pageItems.every((i) => selected.has(keyOf(i)));
  const someSelected = selected.size > 0 && !allSelected;
  const full = selected.size >= MAX_RESTORE_SELECTION;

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
    setMessage({ kind: 'success', text: t('restored', { title: label(item) }) });
  }

  /** API-274: an item that is no longer in the Trash leaves the list too (EC-365); after another error it stays (EC-366). */
  async function deleteForGood(item: TrashItemView) {
    const title = label(item);
    const sure = await confirm({
      title: t('deleteTitle'),
      description: t.rich('deleteQuestion', { item: () => <bdi className="font-medium">{title}</bdi> }),
      confirmLabel: t('deleteForGood'),
    });
    if (!sure) return;
    setDeleting(keyOf(item));
    const res = await api(locale, `/trash/${item.type}/${item.id}`, { method: 'DELETE' });
    setDeleting(null);
    const gone = !res.ok && res.problem.code === 'NOT_FOUND';
    if (res.ok || gone) removeItems(new Set([keyOf(item)]));
    if (res.ok) setMessage({ kind: 'success', text: t('deleted', { title }) });
    else {
      const other = res.problem.code === 'SERVICE_UNAVAILABLE' ? t('deleteFailed') : res.problem.title;
      setMessage({ kind: 'error', text: gone ? t('deleteGone', { title }) : other });
    }
  }

  async function restoreSelected() {
    const chosen = items.filter((i) => selected.has(keyOf(i))).slice(0, MAX_RESTORE_SELECTION);
    if (chosen.length === 0) return;
    setBusy(true);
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
  }

  async function more() {
    if (!cursor) return;
    const res = await api<{ items: TrashItemView[]; nextCursor: string | null }>(
      locale,
      `/trash?limit=50&cursor=${encodeURIComponent(cursor)}`,
    );
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setItems((list) => [...list, ...res.data.items]);
    setCursor(res.data.nextCursor);
  }

  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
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
                onChange={(e) => setSelected(e.target.checked ? new Set(pageItems.map(keyOf)) : new Set())}
              />
              {t('selectAll')}
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <span
                className="text-sm text-mute tabular-nums"
                aria-live="polite"
                data-testid="selected-count"
              >
                {t('selectedCount', { count: selected.size })}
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
            </div>
          </div>
          {full && items.length > MAX_RESTORE_SELECTION ? (
            <p className="mt-2 text-sm text-mute">{t('selectLimit', { max: MAX_RESTORE_SELECTION })}</p>
          ) : null}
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
                    disabled={!checked && full}
                    aria-label={t('selectItem', { title: label(item) })}
                    onChange={(e) => toggle(item, e.target.checked)}
                  />
                  <span className={chipClasses('neutral')}>{t(`type_${item.type}`)}</span>
                  <bdi className="min-w-0 flex-1 break-words font-medium">{item.title || '—'}</bdi>
                  <span className="text-sm text-mute tabular-nums">
                    {t('purgeOn')} <bdi>{format.format(new Date(item.purgeAt))}</bdi>
                  </span>
                  <button
                    type="button"
                    className={buttonClasses('secondary', 'sm')}
                    onClick={() => void restore(item)}
                    aria-label={t('restoreItem', { title: label(item) })}
                  >
                    <Icon name="restore" size={16} />
                    {t('restore')}
                  </button>
                  <button
                    type="button"
                    className={buttonClasses('danger', 'sm')}
                    disabled={deleting !== null}
                    onClick={() => void deleteForGood(item)}
                    aria-label={t('deleteItem', { title: label(item) })}
                  >
                    <Icon name="trash" size={16} />
                    {t('deleteForGood')}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {cursor ? (
        <button type="button" className={`mt-4 ${buttonClasses('secondary')}`} onClick={() => void more()}>
          {t('more')}
        </button>
      ) : null}
      {conflict.dialog}
      {confirmElement}
    </>
  );
}
