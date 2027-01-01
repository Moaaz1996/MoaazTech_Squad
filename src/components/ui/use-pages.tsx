'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { pageOf, pagingOf } from '@/lib/page-numbers';
import type { Rows } from '@/lib/rows';

import { Pagination } from './pagination';
import { useAddress } from './use-address';
import { useRows } from './use-rows';

/** RULE-198: the pages of a list that is already in the browser as a whole: the entries to show, and what goes under them. */
export function usePages<T>(
  list: string,
  name: string,
  items: readonly T[],
  initial: Rows,
  /** The parameter of the address; another one for a second list on the same page. */
  param = 'page',
): [T[], ReactNode] {
  const t = useTranslations('ui');
  const [address, go] = useAddress();
  const [rows, remember] = useRows(list, initial);
  const paging = pagingOf(pageOf(address.get(param)), rows, items.length);
  const open = (page: number) => go({ [param]: page > 1 ? String(page) : null, rows: null });
  return [
    items.slice((paging.page - 1) * rows, paging.page * rows),
    <Pagination
      key={list}
      paging={paging}
      label={t('pagesOf', { list: name })}
      onPage={open}
      rows={rows}
      onRows={(next, page) => {
        remember(next);
        open(page);
      }}
    />,
  ];
}
