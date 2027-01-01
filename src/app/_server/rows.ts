import { cookies } from 'next/headers';

import { pageOf, pagingOf, type Paging } from '@/lib/page-numbers';
import { ROWS_COOKIE, parseRows, rowsOf, type Rows } from '@/lib/rows';

type Address = Record<string, string | string[] | undefined>;

/** RULE-198: the page and the number of rows of a list: what the address asks for, else what this browser remembers. */
export async function listPage(
  list: string,
  address: Promise<Address> | Address,
  first: Rows = 20,
): Promise<{ page: number; rows: Rows }> {
  const [{ page, rows }, jar] = await Promise.all([address, cookies()]);
  return {
    page: pageOf(page),
    rows: rowsOf(rows, parseRows(jar.get(ROWS_COOKIE)?.value).get(list) ?? first),
  };
}

/** One page of a short list that is read as a whole. */
export function pageOfList<T>(
  items: readonly T[],
  { page, rows }: { page: number; rows: Rows },
): { items: T[]; paging: Paging } {
  const paging = pagingOf(page, rows, items.length);
  return { items: items.slice((paging.page - 1) * rows, paging.page * rows), paging };
}
