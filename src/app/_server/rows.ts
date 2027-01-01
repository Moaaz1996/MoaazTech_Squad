import { cookies } from 'next/headers';

import { pageOf } from '@/lib/page-numbers';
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
