/** RULE-188: the numbers to show, with `null` for a gap: first, last, and the pages around the current one. */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  const wanted = [1, page - 1, page, page + 1, pages].filter((n) => n >= 1 && n <= pages);
  const shown = [...new Set(wanted)].sort((a, b) => a - b);
  return shown.flatMap((n, i) => {
    const previous = shown[i - 1] ?? 0;
    if (n - previous === 2) return [n - 1, n]; // a gap of one page is that page
    return n - previous > 2 ? [null, n] : [n];
  });
}

/** The page in an address; anything else than a whole number from 1 is the first page. */
export function pageOf(value: string | string[] | null | undefined): number {
  return typeof value === 'string' && /^[1-9][0-9]{0,5}$/.test(value) ? Number(value) : 1;
}

export interface Paging {
  page: number;
  pages: number;
  total: number;
}

/** RULE-188, EC-377: a page that does not exist becomes the last one that does. `rows`: what is divided into pages, if not the total. */
export function pagingOf(page: number, limit: number, total: number, rows = total): Paging {
  const pages = Math.max(1, Math.ceil(rows / limit));
  return { page: Math.min(page, pages), pages, total };
}
