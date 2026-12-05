import { NextIntlClientProvider } from 'next-intl';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import en from '../../../messages/en.json' with { type: 'json' };

import { Table, type Column } from './table';

interface Row {
  name: string;
  amount: number;
}

const columns: Column<Row>[] = [
  { key: 'name', header: 'Name', cell: (r) => r.name },
  { key: 'amount', header: 'Amount', numeric: true, cell: (r) => r.amount.toFixed(2) },
  { key: 'actions', header: 'Actions', headerHidden: true, cell: () => 'x' },
];

function render(props: Partial<Parameters<typeof Table<Row>>[0]> = {}): string {
  return renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale: 'en',
      messages: en,
      children: createElement(Table<Row>, {
        caption: 'Spend by agent',
        columns,
        rows: [{ name: 'Legal', amount: 1.5 }],
        rowKey: (r: Row) => r.name,
        testId: 'spend',
        ...props,
      }),
    }),
  );
}

describe('NFR-022 shared table (CR-011 design-system.md §8)', () => {
  it('NFR-022 has a caption, column headers with scope and end-aligned tabular numbers', () => {
    const html = render({ rowHeader: true });
    expect(html).toContain('<caption');
    expect(html).toContain('Spend by agent');
    expect(html.match(/<th[^>]*scope="col"/g)).toHaveLength(3);
    expect(html).toMatch(/<th[^>]*scope="row"[^>]*>.*Legal/);
    expect(html).toMatch(/text-end tabular-nums[^"]*"[^>]*>(<span[^>]*>Amount<\/span>)?<span[^>]*>1\.50/);
    expect(html).toContain('<span class="sr-only">Actions</span>');
    expect(html).toContain('sticky top-0');
  });

  it('NFR-022 keeps table roles explicitly in phone card mode and none in scroll mode', () => {
    expect(render({ mobile: 'cards' })).toContain('role="table"');
    const scroll = render({ mobile: 'scroll' });
    expect(scroll).not.toContain('role="table"');
    expect(scroll).toContain('overflow-auto');
  });

  it('NFR-022 shows one empty line when there are no rows, and skeleton rows while loading', () => {
    const empty = render({ rows: [] });
    expect(empty).toContain('data-testid="spend-empty"');
    expect(empty).toContain(en.ui.emptyTable);
    const loading = render({ rows: [], loading: true });
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain('skeleton');
    expect(loading).not.toContain('spend-empty');
  });
});
