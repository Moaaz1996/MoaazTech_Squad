import { describe, expect, it } from 'vitest';

import { effectiveMaxBytes, MB, storageMaxFileBytes, toMb } from './limits';

describe('CR-008 per-file storage limit', () => {
  it('Supabase defaults to its Free plan 50 MB; R2 adds no limit; STORAGE_MAX_FILE_MB wins when set', () => {
    expect(storageMaxFileBytes({ STORAGE_PROVIDER: 'supabase' })).toBe(50 * MB);
    expect(storageMaxFileBytes({ STORAGE_PROVIDER: 'r2' })).toBeNull();
    expect(storageMaxFileBytes({})).toBeNull();
    expect(storageMaxFileBytes({ STORAGE_PROVIDER: 'supabase', STORAGE_MAX_FILE_MB: 5120 })).toBe(5120 * MB);
    expect(storageMaxFileBytes({ STORAGE_PROVIDER: 'r2', STORAGE_MAX_FILE_MB: 100 })).toBe(100 * MB);
  });

  it('the binding limit is the smaller one; messages state whole megabytes', () => {
    expect(effectiveMaxBytes(300 * MB, 50 * MB)).toBe(50 * MB);
    expect(effectiveMaxBytes(25 * MB, 50 * MB)).toBe(25 * MB);
    expect(effectiveMaxBytes(300 * MB, null)).toBe(300 * MB);
    expect(toMb(50 * MB)).toBe(50);
    expect(toMb(50 * MB - 1)).toBe(49);
  });
});
