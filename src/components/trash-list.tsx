'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { useNameConflict } from './name-conflict-dialog';
import { buttonClasses } from './ui/button';
import { chipClasses } from './ui/chip';
import { CARD, PageHeader } from './ui/card';
import { useFormMessage } from './ui/toast';
import { EmptyState } from './ui/empty-state';
import { Icon } from './ui/icons';

export interface TrashItemView {
  type: 'thread' | 'kb_item' | 'document' | 'note' | 'task' | 'meeting';
  id: string;
  title: string;
  trashedAt: string;
  purgeAt: string;
}

/**
 * The Trash for every item type (API-106, API-107, API-039; RULE-008, RULE-064): what was deleted in the last
 * 30 days, with the date it is deleted for good, and Restore.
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
  const conflict = useNameConflict();
  const tc = useTranslations('nameConflict');
  const format = new Intl.DateTimeFormat(intlLocaleOf(locale), { dateStyle: 'medium', timeZone });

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
    setItems((list) => list.filter((i) => !(i.id === item.id && i.type === item.type)));
    setMessage({ kind: 'success', text: t('restored', { title: item.title || t(`type_${item.type}`) }) });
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
        <ul className="mt-6 space-y-2" data-testid="trash-list">
          {items.map((item) => (
            <li
              key={`${item.type}-${item.id}`}
              className={`${CARD} flex flex-wrap items-center gap-3 px-4 py-3 transition-shadow duration-200 hover:shadow-pop`}
            >
              <span className={chipClasses('neutral')}>{t(`type_${item.type}`)}</span>
              <bdi className="min-w-0 flex-1 break-words font-medium">{item.title || '—'}</bdi>
              <span className="text-sm text-mute tabular-nums">
                {t('purgeOn')} <bdi>{format.format(new Date(item.purgeAt))}</bdi>
              </span>
              <button
                type="button"
                className={buttonClasses('secondary', 'sm')}
                onClick={() => void restore(item)}
                aria-label={t('restoreItem', { title: item.title || t(`type_${item.type}`) })}
              >
                <Icon name="restore" size={16} />
                {t('restore')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {cursor ? (
        <button type="button" className={`mt-4 ${buttonClasses('secondary')}`} onClick={() => void more()}>
          {t('more')}
        </button>
      ) : null}
      {conflict.dialog}
    </>
  );
}
