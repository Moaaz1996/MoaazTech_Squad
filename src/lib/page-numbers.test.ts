import { describe, expect, it } from 'vitest';

import { pageNumbers, pageOf } from './page-numbers';

describe('US-182 RULE-188 numbered pages', () => {
  it('TC-590 shows every page of a short list', () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(2, 4)).toEqual([1, 2, 3, 4]);
  });

  it('TC-590 shows first, last and the neighbours of a long list', () => {
    expect(pageNumbers(1, 20)).toEqual([1, 2, null, 20]);
    expect(pageNumbers(4, 20)).toEqual([1, 2, 3, 4, 5, null, 20]);
    expect(pageNumbers(10, 20)).toEqual([1, null, 9, 10, 11, null, 20]);
    expect(pageNumbers(20, 20)).toEqual([1, null, 19, 20]);
  });

  it('TC-590 EC-377 reads the page of an address', () => {
    expect(pageOf('3')).toBe(3);
    for (const wrong of [undefined, null, '', '0', '-1', '1.5', 'x', ['2'], '9999999'])
      expect(pageOf(wrong)).toBe(1);
  });
});
