import { describe, expect, it } from 'vitest';

import { agreedPriceOf, centsOf, lastDayOf, yearSaving } from './price';

describe('US-156 RULE-159 prices', () => {
  it('TC-541 says how much a year saves, and nothing when it saves nothing', () => {
    expect(yearSaving(5000, 50_000)).toEqual({ minor: 10_000, percent: 17 });
    expect(yearSaving(5000, 60_000)).toBeNull();
    expect(yearSaving(0, 0)).toBeNull();
  });

  it('TC-541 reads the typed dollars as cents', () => {
    expect(['50', '50.00', '0', '19.99', '', ' '].map(centsOf)).toEqual([5000, 5000, 0, 1999, null, null]);
  });

  it.each([
    ['month', '2026-12-26', '2027-01-25'],
    ['year', '2026-12-26', '2027-12-25'],
    ['month', '2027-01-31', '2027-02-27'],
    ['month', '2027-03-01', '2027-03-31'],
    ['year', '2028-02-29', '2029-02-27'],
  ] as const)('TC-541 a %s from %s ends on %s', (period, today, last) => {
    expect(lastDayOf(period, today)).toBe(last);
  });

  it('a trial has no price', () => {
    const none = { billing_period: null, list_price_minor: null, discount_percent: null, price_minor: null };
    expect(agreedPriceOf(none)).toBeNull();
    expect(agreedPriceOf(undefined)).toBeNull();
  });
});
