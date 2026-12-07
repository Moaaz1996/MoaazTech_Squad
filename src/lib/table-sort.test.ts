import { describe, expect, it } from 'vitest';

import { firstDirection, formatSort, nextSort, parseSort, sortRows } from './table-sort';

describe('US-070 FR-105 table sorting (design-system.md §8.2)', () => {
  it('US-070 TC-270 reads and writes `<column>-<asc|desc>`; anything else is no sort', () => {
    expect(parseSort('cost-desc', ['cost', 'agent'])).toEqual({ key: 'cost', direction: 'descending' });
    expect(parseSort('agent-asc', ['cost', 'agent'])).toEqual({ key: 'agent', direction: 'ascending' });
    for (const bad of [
      'cost',
      'cost-up',
      'other-asc',
      '-asc',
      'Cost-asc',
      'cost-asc-desc',
      '',
      undefined,
      3,
    ]) {
      expect(parseSort(bad, ['cost', 'agent'])).toBeNull();
    }
    expect(formatSort({ key: 'tokens', direction: 'ascending' })).toBe('tokens-asc');
    expect(formatSort({ key: 'tokens', direction: 'descending' })).toBe('tokens-desc');
  });

  it('US-070 TC-270 first click: numbers and dates largest first, text A to Z; a second click reverses', () => {
    expect(firstDirection('number')).toBe('descending');
    expect(firstDirection('date')).toBe('descending');
    expect(firstDirection('text')).toBe('ascending');
    const first = nextSort(null, 'cost', 'number');
    expect(first).toEqual({ key: 'cost', direction: 'descending' });
    expect(nextSort(first, 'cost', 'number')).toEqual({ key: 'cost', direction: 'ascending' });
    expect(nextSort(first, 'agent', 'text')).toEqual({ key: 'agent', direction: 'ascending' });
    expect(nextSort({ key: 'agent', direction: 'ascending' }, 'agent', 'text').direction).toBe('descending');
  });

  it('US-070 TC-270 numbers sort as numbers, ties keep the server order, the input is not changed', () => {
    const rows = [
      { id: 'a', n: 10 },
      { id: 'b', n: 9 },
      { id: 'c', n: 100 },
      { id: 'd', n: 9 },
    ];
    expect(sortRows(rows, (r) => r.n, 'descending', 'en').map((r) => r.id)).toEqual(['c', 'a', 'b', 'd']);
    expect(sortRows(rows, (r) => r.n, 'ascending', 'en').map((r) => r.id)).toEqual(['b', 'd', 'a', 'c']);
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('US-070 TC-270 text sorts in the UI language (Arabic and English collation, numeric-aware)', () => {
    const names = ['المالية', 'الموارد البشرية', 'القانونية', 'التقنية'];
    expect(sortRows(names, (n) => n, 'ascending', 'ar-SA-u-nu-latn')).toEqual([
      'التقنية',
      'القانونية',
      'المالية',
      'الموارد البشرية',
    ]);
    expect(sortRows(['model-10', 'Model-2', 'model-1'], (n) => n, 'ascending', 'en-GB')).toEqual([
      'model-1',
      'Model-2',
      'model-10',
    ]);
    expect(sortRows(['2026-11-02', '2026-11-10', '2026-11-01'], (d) => d, 'descending', 'en')).toEqual([
      '2026-11-10',
      '2026-11-02',
      '2026-11-01',
    ]);
  });
});
