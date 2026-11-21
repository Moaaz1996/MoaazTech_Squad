import { describe, expect, it } from 'vitest';

import { randomToken, safeEqual, saltedHash, sha256Hex, slowHash, verifySlowHash } from './hash';

describe('hashing helpers', () => {
  it('sha256Hex and salted hashes are stable, salted and separated by kind', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(saltedHash('s', 'ip', '1.2.3.4')).toMatch(/^[0-9a-f]{64}$/);
    expect(saltedHash('s', 'ip', '1.2.3.4')).not.toBe(saltedHash('t', 'ip', '1.2.3.4'));
    expect(saltedHash('s', 'ip', 'x')).not.toBe(saltedHash('s', 'email', 'x'));
  });

  it('random tokens are url-safe and 256-bit by default', () => {
    const t = randomToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(t);
    expect(randomToken(16)).toHaveLength(22);
  });

  it('slow hashes verify only the original secret', async () => {
    const stored = await slowHash('ABCD-2345');
    expect(stored).toMatch(/^scrypt\$/);
    await expect(verifySlowHash('ABCD-2345', stored)).resolves.toBe(true);
    await expect(verifySlowHash('ABCD-2346', stored)).resolves.toBe(false);
    await expect(verifySlowHash('x', 'bcrypt$a$b')).resolves.toBe(false);
    await expect(verifySlowHash('x', 'scrypt$')).resolves.toBe(false);
  });

  it('safeEqual compares in constant time and handles different lengths', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
