import { describe, expect, it } from 'vitest';

import {
  generateRecoveryCode,
  generateRecoveryCodes,
  matchRecoveryCode,
  RECOVERY_CODE_PATTERN,
} from './recovery-codes';

describe('recovery codes (API-005)', () => {
  it('US-001 issues 10 distinct codes in the contract format, stored only as hashes', async () => {
    const { codes, hashes } = await generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(RECOVERY_CODE_PATTERN);
    for (const h of hashes) expect(codes.some((c) => h.includes(c))).toBe(false);
    const stored = hashes.map((code_hash, i) => ({ id: String(i), code_hash }));
    await expect(matchRecoveryCode(codes[3]!, stored)).resolves.toBe('3');
    await expect(matchRecoveryCode('ZZZZ-ZZZZ', stored)).resolves.toBeUndefined();
  });

  it('avoids easily confused characters', () => {
    for (let i = 0; i < 50; i += 1) expect(generateRecoveryCode()).not.toMatch(/[01OI]/);
  });
});
