/**
 * CR-012 (FR-105, D-10, design-system.md §8.2): sorting of the shared table, kept in the page address.
 *
 * A sort is written in one search parameter per table as `<column>-<asc|desc>` (e.g. `agents=cost-desc`). The first
 * click on a column sorts numbers and dates from the largest / newest (descending) and text from A to Z (ascending,
 * collation of the UI language); a second click reverses. Rows are compared on a value given per column; ties keep
 * the server's order, so the result is stable.
 */
export type SortDirection = 'ascending' | 'descending';
export type SortKind = 'number' | 'text' | 'date';

export interface SortState {
  key: string;
  direction: SortDirection;
}

const PATTERN = /^([a-z][a-zA-Z0-9]{0,30})-(asc|desc)$/;

/** Reads `<column>-<asc|desc>`; anything else (or a column that cannot be sorted) means "no sort". */
export function parseSort(value: unknown, keys: readonly string[]): SortState | null {
  if (typeof value !== 'string') return null;
  const [, key, direction] = PATTERN.exec(value) ?? [];
  if (!key || !keys.includes(key)) return null;
  return { key, direction: direction === 'asc' ? 'ascending' : 'descending' };
}

export function formatSort(state: SortState): string {
  return `${state.key}-${state.direction === 'ascending' ? 'asc' : 'desc'}`;
}

/** The direction of a first click on a column of this kind. */
export function firstDirection(kind: SortKind): SortDirection {
  return kind === 'text' ? 'ascending' : 'descending';
}

/** The sort after clicking the header of `key`: the same column reverses, another column starts at its first direction. */
export function nextSort(current: SortState | null, key: string, kind: SortKind): SortState {
  if (current?.key === key) {
    return { key, direction: current.direction === 'ascending' ? 'descending' : 'ascending' };
  }
  return { key, direction: firstDirection(kind) };
}

export type SortValue = number | string;

/**
 * A stable sort of `rows` by `value`: numbers numerically, text with `Intl.Collator` of `locale` (numeric-aware,
 * accents and case only as a last resort). Returns a new array.
 */
export function sortRows<Row>(
  rows: readonly Row[],
  value: (row: Row) => SortValue,
  direction: SortDirection,
  locale: string,
): Row[] {
  const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  const sign = direction === 'ascending' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, v: value(row) }))
    .sort((a, b) => {
      const order =
        typeof a.v === 'number' && typeof b.v === 'number'
          ? a.v - b.v
          : collator.compare(String(a.v), String(b.v));
      return order !== 0 ? sign * order : a.index - b.index;
    })
    .map((entry) => entry.row);
}
