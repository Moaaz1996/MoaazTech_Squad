import { describe, expect, it } from 'vitest';

import { pageAfterRows, parseRows, rowsOf, serializeRowsCookie } from './rows';

describe('US-188 TC-600 rows per page (RULE-198)', () => {
  it('EC-395 takes only the choices 10, 20, 50 and 100, at most 100', () => {
    expect(['10', '20', '50', '100', '1000', '99', '35', '5'].map((v) => rowsOf(v))).toEqual([
      10, 20, 50, 100, 100, 50, 20, 10,
    ]);
    for (const wrong of [undefined, '', 'x', '-5', '0', '2.5', ['50', '20']])
      expect(rowsOf(wrong, 10)).toBe(10);
  });

  it('remembers the choice of each list and keeps the others', () => {
    const one = serializeRowsCookie(null, 'files', 50);
    expect(one).toBe('msq_rows=files.50; Path=/; Max-Age=31536000; SameSite=Lax');
    const two = serializeRowsCookie('files.50~reports.20', 'files', 100, { secure: true });
    expect(two).toBe('msq_rows=reports.20~files.100; Path=/; Max-Age=31536000; SameSite=Lax; Secure');
    expect([...parseRows('reports.20~files.9999~<x>~a b.10')]).toEqual([
      ['reports', 20],
      ['files', 100],
    ]);
  });

  it('keeps the first entry in sight when the number changes', () => {
    expect(pageAfterRows(4, 10, 50)).toBe(1); // entry 31
    expect(pageAfterRows(4, 20, 50)).toBe(2); // entry 61
    expect(pageAfterRows(2, 100, 10)).toBe(11); // entry 101
    expect(pageAfterRows(1, 20, 10)).toBe(1);
  });
});
