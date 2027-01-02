'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { pageNumbers } from '@/lib/page-numbers';

import { ROWS, pageAfterRows, rowsOf, type Rows } from '@/lib/rows';

import { nonCredentialInputProps } from '../form-fields';

import { SELECT_INLINE } from './field';
import { Icon } from './icons';

export interface PagingView {
  page: number;
  pages: number;
  total: number;
}

const BUTTON =
  'grid h-10 min-w-10 place-items-center rounded-control px-2 text-sm font-semibold tabular-nums transition-colors';

/**
 * CR-042 (RULE-188): "Previous", the numbers and "Next". With one page there is nothing to choose. CR-045 (RULE-198): with `rows` also
 * how many entries a page shows; a change opens the page that still shows the first entry. Nothing with 10 entries or fewer.
 */
export function Pagination({
  paging,
  label,
  onPage,
  rows,
  onRows,
  busy = false,
}: {
  paging: PagingView | null;
  /** What the pages belong to, for screen readers. */
  label: string;
  onPage: (page: number) => void;
  rows?: Rows;
  onRows?: (rows: Rows, page: number) => void;
  busy?: boolean;
}) {
  const t = useTranslations('ui');
  const number = new Intl.NumberFormat(intlLocaleOf(useLocale() as Locale));
  const id = useId();
  if (!paging) return null;
  const { page, pages, total } = paging;
  const choice = rows !== undefined && onRows !== undefined && total > ROWS[0];
  if (pages < 2 && !choice) return null;
  const step = (to: number, name: string, icon: string) => (
    <button
      type="button"
      aria-label={name}
      title={name}
      disabled={busy || to < 1 || to > pages}
      onClick={() => onPage(to)}
      className={`${BUTTON} text-ink hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40`}
    >
      <Icon name="chevron" size={16} className={icon} />
    </button>
  );
  return (
    <nav
      aria-label={label}
      className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-3"
      data-testid="pagination"
    >
      {pages > 1 ? (
        <div className="flex items-center gap-0.5 rounded-card border border-line bg-surface p-1 shadow-card sm:gap-1">
          {step(page - 1, t('previousPage'), '-scale-x-100 rtl:scale-x-100')}
          {pageNumbers(page, pages).map((n, i) =>
            n === null ? (
              <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-mute">
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                aria-label={t('pageNumber', { page: number.format(n) })}
                aria-current={n === page ? 'page' : undefined}
                disabled={busy}
                onClick={() => onPage(n)}
                className={`${BUTTON} ${n === page ? 'bg-brand-gradient-strong text-on-brand' : 'text-ink hover:bg-surface-2'}`}
              >
                {number.format(n)}
              </button>
            ),
          )}
          {step(page + 1, t('nextPage'), 'rtl:-scale-x-100')}
        </div>
      ) : null}
      {choice ? (
        <span className="flex items-center gap-2 text-sm">
          <label htmlFor={id} className="text-mute">
            {t('rowsPerPage')}
          </label>
          <select
            {...nonCredentialInputProps}
            id={id}
            value={rows}
            disabled={busy}
            onChange={(e) => {
              const next = rowsOf(e.target.value);
              onRows(next, pageAfterRows(page, rows, next));
            }}
            className={SELECT_INLINE}
            data-testid="rows-per-page"
          >
            {ROWS.map((n) => (
              <option key={n} value={n}>
                {number.format(n)}
              </option>
            ))}
          </select>
        </span>
      ) : null}
    </nav>
  );
}
