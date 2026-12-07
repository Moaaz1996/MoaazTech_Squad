import { NextIntlClientProvider } from 'next-intl';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import en from '../../../messages/en.json' with { type: 'json' };

import { Table, type Column } from './table';

// The sort controls change the page address through the Next.js router, which is not available here.
vi.mock('./use-query-update', () => ({
  useQueryUpdate: () => ({ update: () => undefined, pending: false, params: new URLSearchParams() }),
}));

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

describe('US-070 US-071 FR-105 sortable table (CR-012 design-system.md §8.2)', () => {
  const rows = [
    { name: 'Legal', amount: 1.5 },
    { name: 'Finance', amount: 12 },
    { name: 'HR', amount: 3 },
  ];
  const sortable: Column<Row>[] = [
    { key: 'name', header: 'Name', cell: (r) => r.name, sort: { kind: 'text', value: (r) => r.name } },
    {
      key: 'amount',
      header: 'Amount',
      numeric: true,
      cell: (r) => r.amount.toFixed(2),
      sort: { kind: 'number', value: (r) => r.amount },
    },
    { key: 'note', header: 'Note', cell: () => '-' },
  ];
  const order = (html: string) => [...html.matchAll(/>(Legal|Finance|HR)</g)].map((m) => m[1]);

  it('US-070 TC-270 a sortable title is a button in the header; only the sorted column has aria-sort', () => {
    const html = render({
      columns: sortable,
      rows,
      sort: { param: 'sortAgents', state: { key: 'amount', direction: 'descending' } },
    });
    expect(html.match(/<th[^>]*aria-sort=/g)).toHaveLength(1);
    expect(html).toMatch(/<th[^>]*aria-sort="descending"[^>]*><button type="button"[^>]*>Amount/);
    expect(html.match(/<th[^>]*><button type="button"/g)).toHaveLength(2); // Note is not sortable
    expect(html).toContain('data-testid="spend-sort-amount"');
    expect(order(html)).toEqual(['Finance', 'HR', 'Legal']);
    const ascending = render({
      columns: sortable,
      rows,
      sort: { param: 'sortAgents', state: { key: 'name', direction: 'ascending' } },
    });
    expect(ascending).toMatch(/aria-sort="ascending"[^>]*><button[^>]*>Name/);
    expect(order(ascending)).toEqual(['Finance', 'HR', 'Legal']);
  });

  it('US-070 without a sort the server order stays and no header has aria-sort; card mode adds "Sort by"', () => {
    const html = render({
      columns: sortable,
      rows,
      mobile: 'cards',
      sort: { param: 'sortAgents', state: null },
    });
    expect(html).not.toContain('aria-sort');
    expect(order(html)).toEqual(['Legal', 'Finance', 'HR']);
    expect(html).toContain('data-testid="spend-sort-select"');
    expect(html).toContain(en.ui.sortBy);
    expect(html).toContain(en.ui.sortDefault);
    expect(html).toContain('Amount, highest first');
    expect(html).toContain('Name, A to Z');
    expect(
      render({ columns: sortable, rows, mobile: 'scroll', sort: { param: 'x', state: null } }),
    ).not.toContain('sort-select');
  });

  it('US-071 order mode: the rows come sorted from the server and the header writes asc or desc', () => {
    const when: Column<Row>[] = [
      { key: 'when', header: 'When', cell: (r) => r.name, sort: { kind: 'date' } },
    ];
    const html = render({
      columns: when,
      rows,
      sort: { param: 'order', encode: 'order', state: { key: 'when', direction: 'descending' } },
    });
    expect(html).toMatch(/aria-sort="descending"/);
    expect(html).toContain('When, oldest first');
  });
});
