import { pageOf } from './page-numbers';

/**
 * CR-045 (RULE-198): how many rows a list shows on one page. The choice is remembered for each list in this browser, in one small
 * cookie that the server reads (no second load); not sensitive, so not HttpOnly.
 */
export const ROWS = [10, 20, 50, 100] as const;
export type Rows = (typeof ROWS)[number];
export const ROWS_COOKIE = 'msq_rows';
/** One year, in seconds. */
const MAX_AGE = 365 * 24 * 60 * 60;
const ENTRY = /^([a-z-]{1,30})\.([0-9]{1,4})$/;

/** The nearest choice that is not larger; more than 100 is 100 (EC-395). Anything else than a number: the first choice of the list. */
export function rowsOf(value: unknown, first: Rows = 20): Rows {
  const wanted = pageOf(typeof value === 'number' ? String(value) : (value as string | undefined));
  if (wanted === 1) return first;
  return ROWS.findLast((n) => n <= wanted) ?? 10;
}

/** `files.50~reports.10` → what was chosen for each list. */
export function parseRows(cookie: string | null | undefined): Map<string, Rows> {
  const entries = (cookie ?? '').split('~').flatMap((part) => {
    const [, list, rows] = ENTRY.exec(part) ?? [];
    return list ? [[list, rowsOf(rows)] as const] : [];
  });
  return new Map(entries);
}

/** The `document.cookie` string after a choice, with the choices of the other lists (at most 40). */
export function serializeRowsCookie(
  current: string | null | undefined,
  list: string,
  rows: Rows,
  { secure = false }: { secure?: boolean } = {},
): string {
  const all = parseRows(current);
  all.delete(list);
  const value = [...[...all].slice(-39), [list, rows] as const].map((e) => e.join('.')).join('~');
  return `${ROWS_COOKIE}=${value}; Path=/; Max-Age=${MAX_AGE}; SameSite=Lax${secure ? '; Secure' : ''}`;
}

/** The page that still shows the first entry of the page that was open (RULE-198). */
export function pageAfterRows(page: number, before: Rows, after: Rows): number {
  return Math.floor(((page - 1) * before) / after) + 1;
}
