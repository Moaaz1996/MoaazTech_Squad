import { describe, expect, it } from 'vitest';

import { failureReason } from './runner';

describe('failureReason (DEF-026)', () => {
  it('DEF-026 logs internal codes such as a storage status', () => {
    expect(failureReason(new Error('STORAGE_PUT_FAILED_403'))).toBe('STORAGE_PUT_FAILED_403');
    expect(failureReason(new Error('STORAGE_GET_FAILED_500'))).toBe('STORAGE_GET_FAILED_500');
  });

  it('DEF-026 leaves out any message that could hold names, keys or content', () => {
    expect(failureReason(new Error('ENOENT: no such file /tmp/report.pdf'))).toBeUndefined();
    expect(failureReason(new Error('invalid key sk-123'))).toBeUndefined();
    expect(failureReason(new Error(''))).toBeUndefined();
    expect(failureReason(new Error('X'.repeat(80)))).toBeUndefined();
    expect(failureReason('STORAGE_PUT_FAILED_403')).toBeUndefined();
    expect(failureReason(undefined)).toBeUndefined();
  });
});
