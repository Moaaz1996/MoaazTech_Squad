'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import type { SortDirection } from '@/lib/table-sort';

import { nonCredentialInputProps } from '../form-fields';
import { SELECT_INLINE } from './field';
import { Icon } from './icons';
import { useQueryUpdate } from './use-query-update';

/**
 * CR-012 (FR-105, design-system.md §8.2): the button inside a sortable column header. Clicking it (or Enter /
 * Space) writes the next sort into the page address; the `<th>` around it carries `aria-sort`. The arrow shows the
 * direction (up = ascending, down = descending); an unsorted column shows a neutral double arrow.
 */
export function SortHeaderButton({
  param,
  next,
  direction,
  resetParams = [],
  testId,
  children,
}: {
  param: string;
  /** The parameter value after a click. */
  next: string;
  /** This column's current direction, or null when another column (or none) is sorted. */
  direction: SortDirection | null;
  resetParams?: readonly string[];
  testId?: string;
  children: ReactNode;
}) {
  const { update } = useQueryUpdate();
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={() => update({ [param]: next, ...Object.fromEntries(resetParams.map((p) => [p, null])) })}
      className={`-mx-1.5 inline-flex min-h-8 items-center gap-1 rounded-chip px-1.5 text-xs font-semibold hover:bg-surface hover:text-ink ${
        direction ? 'text-ink' : 'text-mute'
      }`}
    >
      {children}
      <Icon
        name={
          direction === 'ascending'
            ? 'sortAscending'
            : direction === 'descending'
              ? 'sortDescending'
              : 'sortNone'
        }
        size={14}
        className={direction ? '' : 'opacity-60'}
      />
    </button>
  );
}

/**
 * Card mode on phones (DEV-132, design-system.md §8.2): a "Sort by" select above the cards with the same choices as
 * the column headers.
 */
export function SortSelect({
  param,
  value,
  options,
  resetParams = [],
  testId,
}: {
  param: string;
  /** The current parameter value ('' = the default order). */
  value: string;
  options: readonly { value: string; label: string }[];
  resetParams?: readonly string[];
  testId?: string;
}) {
  const t = useTranslations('ui');
  const { update } = useQueryUpdate();
  return (
    <label className="mb-2 flex items-center gap-2 text-sm font-medium sm:hidden">
      {t('sortBy')}
      <select
        {...nonCredentialInputProps}
        data-testid={testId}
        value={value}
        onChange={(event) =>
          update({
            [param]: event.target.value || null,
            ...Object.fromEntries(resetParams.map((p) => [p, null])),
          })
        }
        className={`min-w-0 flex-1 ${SELECT_INLINE}`}
      >
        {value === '' ? <option value="">{t('sortDefault')}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
