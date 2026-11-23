import { describe, expect, it } from 'vitest';

import { contentHash, excerpt, normaliseText, numbersConflict } from './normalize';

describe('RULE-020 normalised text and conflicts', () => {
  it('US-025 TC-078 the same statement in different spelling has the same hash', () => {
    expect(contentHash('VAT in KSA is 15%.')).toBe(contentHash('  vat IN ksa is 15% '));
    expect(normaliseText('ضريبةُ القيمةِ المضافة ١٥٪')).toBe(normaliseText('ضريبة القيمة المضافة 15٪'));
    expect(normaliseText('إدارة الموارد')).toBe('اداره الموارد');
    expect(normaliseText('Rate 2.5% now.')).toBe('rate 2.5% now');
  });

  it('US-025 TC-079 same words with different numbers conflict', () => {
    expect(numbersConflict('VAT in KSA is 15%', 'VAT in KSA is 5%')).toBe(true);
    expect(numbersConflict('VAT in KSA is 15%', 'VAT in KSA is 15%')).toBe(false);
    expect(numbersConflict('VAT in KSA is 15%', 'Zakat is due yearly')).toBe(false);
    expect(numbersConflict('Office opens at nine', 'Office opens at ten')).toBe(false);
  });

  it('cuts excerpts to 300 characters', () => {
    expect(excerpt('a'.repeat(400))).toHaveLength(300);
    expect(excerpt(' short  text ')).toBe('short text');
  });
});
