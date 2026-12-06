import { useTranslations } from 'next-intl';
import { useId, type ReactNode } from 'react';

export interface Column<Row> {
  key: string;
  header: ReactNode;
  /** The label shown next to the value when the row becomes a card on a phone (default: the header). */
  label?: ReactNode;
  /** Numbers, amounts and dates: aligned at the inline end with tabular numerals. */
  numeric?: boolean;
  /** Only shown visually to screen-reader users (e.g. an actions column). */
  headerHidden?: boolean;
  cell: (row: Row) => ReactNode;
  className?: string;
}

/**
 * How the table fits a screen under 640 px: `cards` turns each row into a card of label / value pairs; `scroll`
 * keeps the table and scrolls it sideways inside its own container. The page itself never scrolls sideways.
 */
export type MobileLayout = 'cards' | 'scroll';

/**
 * CR-011 table (design-system.md §8, PR 3): tokens only; a `<caption>` names it (visible or for screen readers);
 * header cells carry `scope="col"`, the first cell of a row can be a row header; the header sticks while the table
 * scrolls inside its container; rows highlight on hover; numbers and dates sit at the inline end in tabular
 * numerals; loading shows skeleton rows (`aria-busy`), an empty table one line. Logical properties only (RTL).
 *
 * In card mode the table keeps its ARIA roles explicitly (`role="table"` …), because changing `display` on table
 * elements removes their table semantics in some browsers.
 */
export function Table<Row>({
  caption,
  captionHidden = false,
  columns,
  rows,
  rowKey,
  rowHeader = false,
  loading = false,
  empty,
  mobile = 'cards',
  maxHeight = 'max-h-[70vh]',
  testId,
  footer,
}: {
  caption: ReactNode;
  captionHidden?: boolean;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row, index: number) => string;
  /** The first column names the row (`<th scope="row">`). */
  rowHeader?: boolean;
  loading?: boolean;
  /** Shown when there are no rows and nothing is loading. */
  empty?: ReactNode;
  mobile?: MobileLayout;
  /** Tailwind max-height of the scroll container, so the header can stick. */
  maxHeight?: string;
  testId?: string;
  footer?: ReactNode;
}) {
  const t = useTranslations('ui');
  const captionId = useId();
  const cards = mobile === 'cards';
  // Card mode: under 640 px every table part becomes a block; above, normal table layout.
  const block = cards ? 'max-sm:block' : '';
  const align = (c: Column<Row>) => (c.numeric ? 'text-end tabular-nums whitespace-nowrap' : 'text-start');

  return (
    <div
      data-testid={testId}
      data-mobile={mobile}
      // The box scrolls (sideways on phones, or a long table under its sticky header): keyboard users reach it with
      // Tab and scroll it with the arrow keys (WCAG 2.1.1, axe scrollable-region-focusable); named by the caption.
      role="region"
      aria-labelledby={captionId}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be reachable by keyboard
      tabIndex={0}
      className={`relative rounded-card border border-line bg-surface shadow-card ${
        cards
          ? `max-sm:max-h-none max-sm:overflow-visible max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none`
          : ''
      } ${maxHeight} overflow-auto overscroll-x-contain focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
    >
      <table
        role={cards ? 'table' : undefined}
        aria-busy={loading || undefined}
        className={`w-full border-separate border-spacing-0 text-sm ${block} ${cards ? '' : 'min-w-[36rem]'}`}
      >
        <caption
          id={captionId}
          className={
            captionHidden
              ? 'sr-only'
              : `px-4 pt-3 pb-2 text-start font-display text-base font-semibold ${cards ? 'max-sm:block max-sm:px-0' : ''}`
          }
        >
          {caption}
        </caption>
        <thead role={cards ? 'rowgroup' : undefined} className={cards ? 'max-sm:sr-only' : ''}>
          <tr role={cards ? 'row' : undefined}>
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                role={cards ? 'columnheader' : undefined}
                className={`sticky top-0 z-10 border-b border-line bg-surface-2 px-4 py-2.5 text-xs font-semibold text-mute ${align(c)}`}
              >
                {c.headerHidden ? <span className="sr-only">{c.header}</span> : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody
          role={cards ? 'rowgroup' : undefined}
          className={`${block} ${cards ? 'max-sm:space-y-2' : ''}`}
        >
          {loading
            ? Array.from({ length: 3 }, (_, i) => (
                <tr
                  key={`skeleton-${i}`}
                  role={cards ? 'row' : undefined}
                  aria-hidden="true"
                  className={block}
                >
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      role={cards ? 'cell' : undefined}
                      className={`border-b border-line px-4 py-3 ${cards ? 'max-sm:block max-sm:border-0' : ''}`}
                    >
                      <span className="skeleton block h-3 w-3/4" />
                    </td>
                  ))}
                </tr>
              ))
            : null}
          {!loading && rows.length === 0 ? (
            <tr role={cards ? 'row' : undefined} className={block}>
              <td
                role={cards ? 'cell' : undefined}
                colSpan={columns.length}
                className={`px-4 py-8 text-center text-mute ${cards ? 'max-sm:block max-sm:rounded-card max-sm:border max-sm:border-dashed max-sm:border-line max-sm:bg-surface' : ''}`}
                data-testid={testId ? `${testId}-empty` : undefined}
              >
                {empty ?? t('emptyTable')}
              </td>
            </tr>
          ) : null}
          {!loading
            ? rows.map((row, index) => (
                <tr
                  key={rowKey(row, index)}
                  role={cards ? 'row' : undefined}
                  className={`transition-colors duration-150 hover:bg-surface-2/70 ${
                    cards
                      ? 'max-sm:block max-sm:rounded-card max-sm:border max-sm:border-line max-sm:bg-surface max-sm:p-3 max-sm:shadow-card'
                      : ''
                  }`}
                >
                  {columns.map((c, ci) => {
                    const header = rowHeader && ci === 0;
                    const Cell = header ? 'th' : 'td';
                    return (
                      <Cell
                        key={c.key}
                        scope={header ? 'row' : undefined}
                        role={cards ? (header ? 'rowheader' : 'cell') : undefined}
                        className={`border-b border-line px-4 py-3 align-top ${header ? 'font-medium text-ink' : ''} ${align(c)} ${
                          cards
                            ? 'max-sm:flex max-sm:items-baseline max-sm:justify-between max-sm:gap-4 max-sm:border-0 max-sm:px-1 max-sm:py-1 max-sm:text-end'
                            : ''
                        } ${c.className ?? ''}`}
                      >
                        {cards && !c.headerHidden ? (
                          <span aria-hidden="true" className="text-xs font-semibold text-mute sm:hidden">
                            {c.label ?? c.header}
                          </span>
                        ) : null}
                        <span className={cards ? 'min-w-0 max-sm:break-words' : undefined}>
                          {c.cell(row)}
                        </span>
                      </Cell>
                    );
                  })}
                </tr>
              ))
            : null}
        </tbody>
      </table>
      {footer ? <div className="border-t border-line px-4 py-3">{footer}</div> : null}
    </div>
  );
}
