'use client';

import { useTranslations } from 'next-intl';

import { useRouter } from '@/lib/i18n/navigation';
import type { Rows } from '@/lib/rows';

import { Pagination, type PagingView } from './pagination';
import { useQueryUpdate } from './use-query-update';
import { useRows } from './use-rows';

/**
 * RULE-198: the pages of a list that the server renders. The page is in the address, the number of rows is remembered in this
 * browser; the server reads both (`listPage`).
 */
export function AddressPages({
  list,
  name,
  paging,
  rows: initial,
}: {
  /** The name under which the number of rows is remembered. */
  list: string;
  /** What the pages belong to, for screen readers. */
  name: string;
  paging: PagingView | undefined;
  rows: Rows;
}) {
  const t = useTranslations('ui');
  const router = useRouter();
  const { update, pending, params } = useQueryUpdate();
  const [rows, remember] = useRows(list, initial);
  const open = (page: number) => update({ page: page > 1 ? String(page) : null, rows: null });
  return (
    <Pagination
      paging={paging ?? null}
      label={t('pagesOf', { list: name })}
      busy={pending}
      onPage={open}
      rows={rows}
      onRows={(next, page) => {
        remember(next);
        // The same address is not loaded again by itself.
        if (!params.has('rows') && (params.get('page') ?? '1') === String(page)) router.refresh();
        else open(page);
      }}
    />
  );
}
