'use client';

import { useLocale, useTranslations } from 'next-intl';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { pageNumbers } from '@/lib/page-numbers';

import { Icon } from './icons';

export interface PagingView {
  page: number;
  pages: number;
  total: number;
}

const BUTTON =
  'grid h-10 min-w-10 place-items-center rounded-control px-2 text-sm font-semibold tabular-nums transition-colors';

/** CR-042 (RULE-188): "Previous", the numbers and "Next". With one page there is nothing to choose. */
export function Pagination({
  paging,
  label,
  onPage,
  busy = false,
}: {
  paging: PagingView | null;
  /** What the pages belong to, for screen readers. */
  label: string;
  onPage: (page: number) => void;
  busy?: boolean;
}) {
  const t = useTranslations('ui');
  const number = new Intl.NumberFormat(intlLocaleOf(useLocale() as Locale));
  if (!paging || paging.pages < 2) return null;
  const { page, pages } = paging;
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
    <nav aria-label={label} className="mt-6 flex justify-center" data-testid="pagination">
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
    </nav>
  );
}
